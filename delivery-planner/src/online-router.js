/* Autori v0.11: directed OSRM requests, cancellable work and bounded matrix reuse.
 * Costs describe the installed OSRM profile's chosen paths, not shortest road mileage.
 * No straight-line fallback; unreachable pairs stay Infinity. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.AutoriOnline=api;})(typeof globalThis==='undefined'?this:globalThis,function(){
'use strict';
const MAX_POINTS=20, DEDICATED_MAX=1000, BLOCK_SIZE=64, MAX_SNAP=500;
const DEMO_ENDPOINT='https://router.project-osrm.org';
function coord(n){
  if(!n||!Number.isFinite(n.lat)||!Number.isFinite(n.lon)||Math.abs(n.lat)>85||Math.abs(n.lon)>180)
    throw Error('Choose a coordinate between latitude −85 and 85 and longitude −180 and 180.');
  return `${n.lon.toFixed(6)},${n.lat.toFixed(6)}`;
}
function signature(nodes){return nodes.map(n=>`${n.id}:${coord(n)}`).join(';');}
function endpointURL(endpoint){
  const u=new URL(endpoint,globalThis.location?.href||'http://localhost/');
  if(u.username||u.password||u.hash||u.search)throw Error('Invalid routing endpoint.');
  if(u.protocol!=='https:'&&!(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)))
    throw Error('Dedicated routing requires HTTPS or a local HTTP server.');
  return u.href.replace(/\/$/,'');
}
function checkWaypoint(w){
  if(!w||!Number.isFinite(w.distance)||w.distance<0||w.distance>MAX_SNAP||!Array.isArray(w.location)||w.location.length!==2||w.location.some(v=>!Number.isFinite(v))||Math.abs(w.location[0])>180||Math.abs(w.location[1])>90)
    throw Error('A selected location is more than 500 metres from a routable road, or outside this routing dataset. Move it closer to a street in the supported area.');
  return w;
}
function validateBlock(body,n,m){
  if(body?.code!=='Ok')throw Error('Road service could not connect the selected locations. '+String(body?.message||body?.code||'Unknown response'));
  if(body.fallback_speed_cells?.length)throw Error('The road service returned estimated straight-line costs. The planner requires actual road paths.');
  const check=(a,name)=>{
    if(!Array.isArray(a)||a.length!==n||a.some(r=>!Array.isArray(r)||r.length!==m||r.some(v=>v!==null&&(!Number.isFinite(v)||v<0))))
      throw Error('Road service returned an invalid '+name+' matrix.');
    return a;
  };
  const d=check(body.distances,'distance'),t=check(body.durations,'duration');
  if(!Array.isArray(body.sources)||body.sources.length!==n||!Array.isArray(body.destinations)||body.destinations.length!==m)
    throw Error('Missing snapped road coordinates.');
  body.sources.forEach(checkWaypoint);body.destinations.forEach(checkWaypoint);
  for(let i=0;i<n;i++)for(let j=0;j<m;j++)if((d[i][j]===null)!==(t[i][j]===null))throw Error('Inconsistent road reachability.');
  return {d,t,sources:body.sources,destinations:body.destinations};
}
function makeMatrix(ids,d,t,snapped=[]){
  const n=ids.length;
  if(new Set(ids).size!==n||d.length!==n*n||t.length!==n*n)throw Error('Invalid assembled matrix.');
  const index=new Map(ids.map((id,i)=>[id,i]));
  function get(a,b,m){const i=index.get(a),j=index.get(b);return i===undefined||j===undefined?Infinity:m[i*n+j];}
  return {index,ids,d,t,snapped,dist:(a,b)=>get(a,b,d),minutes:(a,b)=>get(a,b,t)/60,path:()=>[]};
}
function validateMatrix(body,nodes){
  const n=nodes.length,q=validateBlock(body,n,n),d=new Float64Array(n*n),t=new Float64Array(n*n);
  for(let i=0;i<n;i++)for(let j=0;j<n;j++){d[i*n+j]=q.d[i][j]??Infinity;t[i*n+j]=q.t[i][j]??Infinity;}
  return makeMatrix(nodes.map(x=>x.id),d,t,q.sources.map((w,i)=>({id:nodes[i].id,distance:w.distance,lat:w.location[1],lon:w.location[0]})));
}
function validateGeometry(body){
  const r=body?.routes?.[0],coords=r?.geometry?.coordinates;
  if(body?.code!=='Ok'||!Number.isFinite(r?.distance)||r.distance<0||!Number.isFinite(r?.duration)||r.duration<0||!Array.isArray(coords)||coords.length<2||coords.some(c=>!Array.isArray(c)||c.length<2||!Number.isFinite(c[0])||!Number.isFinite(c[1])||Math.abs(c[0])>180||Math.abs(c[1])>90))
    throw Error('A road path could not be drawn.');
  if(body.waypoints)body.waypoints.forEach(checkWaypoint);
  return {latlngs:coords.map(c=>[c[1],c[0]]),metres:r.distance,seconds:r.duration};
}
function abortError(){const e=Error('Calculation cancelled. Your selected points are kept.');e.name='AbortError';return e;}
function throwIfAborted(signal){if(signal?.aborted)throw abortError();}
function abortable(promise,signal){
  if(!signal)return promise;
  if(signal.aborted)return Promise.reject(abortError());
  return new Promise((resolve,reject)=>{
    const stop=()=>{signal.removeEventListener('abort',stop);reject(abortError());};
    signal.addEventListener('abort',stop,{once:true});
    promise.then(x=>{signal.removeEventListener('abort',stop);resolve(x);},e=>{signal.removeEventListener('abort',stop);reject(e);});
  });
}
function wait(ms,signal){
  if(signal?.aborted)return Promise.reject(abortError());
  return new Promise((resolve,reject)=>{
    const stop=()=>{clearTimeout(timer);signal?.removeEventListener('abort',stop);reject(abortError());};
    const timer=setTimeout(()=>{signal?.removeEventListener('abort',stop);resolve();},ms);
    signal?.addEventListener('abort',stop,{once:true});
  });
}
function client({fetcher=globalThis.fetch.bind(globalThis),endpoint=DEMO_ENDPOINT,dedicated=false,maxPoints=DEDICATED_MAX,blockSize=BLOCK_SIZE,minInterval=dedicated?150:1100,timeout=dedicated?120000:20000,dataVersion='unspecified',cacheTtlMs=300000,retries=1}={}){
  const base=endpointURL(endpoint);
  if(base===DEMO_ENDPOINT||new URL(base).hostname==='router.project-osrm.org'){dedicated=false;minInterval=Math.max(minInterval,1100);}
  if(!Number.isFinite(minInterval)||minInterval<0||!Number.isFinite(timeout)||timeout<1)throw Error('Invalid road-service timing settings.');
  if(!Number.isFinite(maxPoints)||!Number.isFinite(blockSize))throw Error('Invalid road-service size settings.');
  const limit=dedicated?Math.min(DEDICATED_MAX,Math.max(2,Math.floor(maxPoints))):MAX_POINTS;
  const block=Math.min(BLOCK_SIZE,Math.max(1,Math.floor(blockSize)));
  const ttl=Math.max(0,Math.min(3600000,Number(cacheTtlMs)||0)),maxRetries=Math.max(0,Math.min(2,Math.floor(retries)||0));
  const identity=base+'|driving|'+String(dataVersion);let last=-Infinity,queue=Promise.resolve(),cache=null,observedVersion=null;
  let diagnostics={requests:0,networkCells:0,reusedCells:0,selfCells:0,totalCells:0,elapsedMs:0,dataVersion:String(dataVersion),cacheAgeMs:null};
  function clearCache(){cache=null;observedVersion=null;}
  function stats(){return {...diagnostics};}
  function errorMessage(res,detail,requestNodes){
    const code=typeof detail?.code==='string'?detail.code.slice(0,80):'',message=typeof detail?.message==='string'?detail.message.slice(0,500):'';
    let explanation=`Road service returned HTTP ${res.status}${code?` (${code})`:''}${message?`: ${message.replace(/\.$/,'')}`:''}`;
    if(code==='NoSegment'){
      const match=message.match(/coordinate\s+(\d+)\b/i),index=match?Number(match[1]):-1,n=requestNodes[index];
      explanation+=n?`. Problem location: ${String(n.label||`Point ${n.id}`).slice(0,100)} (${n.lat.toFixed(5)}, ${n.lon.toFixed(5)}). Move it closer to a drivable road within the selected region`:'. At least one point could not be matched to a drivable road within the selected region and 500 m snap limit';
    }else if(code==='TooBig')explanation+='. The installed road engine rejected the batch size; check its configured table limit';
    else if(res.status===429)explanation+='. The road service is busy; wait briefly before trying again';
    else if(res.status===502||res.status===503||res.status===504)explanation+='. Check that the selected routing engine and region are running';
    return explanation;
  }
  async function request(url,requestNodes=[],signal){
    const run=async()=>{
      throwIfAborted(signal);
      for(let attempt=0;;attempt++){
        await wait(Math.max(0,last+minInterval-Date.now()),signal);throwIfAborted(signal);last=Date.now();
        const controller=new AbortController();let timedOut=false;
        const cancel=()=>controller.abort();signal?.addEventListener('abort',cancel,{once:true});
        const timer=setTimeout(()=>{timedOut=true;controller.abort();},timeout);
        try{
          diagnostics.requests++;
          const res=await fetcher(url,{signal:controller.signal,credentials:'omit',referrerPolicy:'strict-origin-when-cross-origin',redirect:'error',cache:'no-store'});
          throwIfAborted(signal);
          const version=res.headers?.get?.('X-Autori-Data-Version');
          if(version&&observedVersion&&version!==observedVersion){clearCache();throw Error('The road dataset changed during this session. Refresh road data and calculate again.');}
          if(version)observedVersion=version;
          if(!res.ok){
            let detail=null;try{detail=await res.json();}catch{}
            if([429,503].includes(res.status)&&attempt<maxRetries){
              const header=Number(res.headers?.get?.('Retry-After'));
              clearTimeout(timer);signal?.removeEventListener('abort',cancel);
              await wait(Math.max(1000,Math.min(10000,Number.isFinite(header)&&header>0?header*1000:1000*(attempt+1))),signal);continue;
            }
            throw Error(errorMessage(res,detail,requestNodes));
          }
          let body;try{body=await res.json();}catch{throw Error('The road service returned an unreadable response. Check the routing endpoint.');}
          throwIfAborted(signal);
          if(body?.code&&body.code!=='Ok')throw Error(errorMessage({status:200},body,requestNodes));
          return body;
        }catch(e){
          if(signal?.aborted)throw abortError();
          if(timedOut){const err=Error(`Road service timed out after ${Math.round(timeout/1000)} seconds. Your selected points are kept.`);err.name='TimeoutError';throw err;}
          if(e.name==='AbortError')throw e;
          if(e instanceof TypeError)throw Error('Cannot reach the selected road service. Check the connection, HTTPS configuration and supported region.');
          throw e;
        }finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);}
      }
    };
    const next=queue.then(run,run);queue=next.catch(()=>{});return abortable(next,signal);
  }
  function addSnap(snapped,i,w,node){
    const prev=snapped[i],cur={id:node.id,distance:w.distance,lat:w.location[1],lon:w.location[0]};
    if(prev&&(Math.abs(prev.lat-cur.lat)>1e-5||Math.abs(prev.lon-cur.lon)>1e-5)){
      clearCache();throw Error(`Road matching changed for ${node.label||'a selected point'}. Refresh the road data and calculate again.`);
    }
    snapped[i]=prev?{...prev,distance:Math.max(prev.distance,cur.distance)}:cur;
  }
  async function table(nodes,onProgress=()=>{},options={}){
    const signal=options.signal;throwIfAborted(signal);
    if(!Array.isArray(nodes)||nodes.length<2||nodes.length>limit)throw Error(`This routing mode supports 2–${limit} selected locations in total (warehouses plus deliveries).`);
    if(new Set(nodes.map(x=>x.id)).size!==nodes.length)throw Error('Duplicate node IDs.');
    const keys=nodes.map(coord),start=Date.now(),n=nodes.length;
    diagnostics={requests:0,networkCells:0,reusedCells:0,selfCells:0,totalCells:n*n,elapsedMs:0,dataVersion:String(dataVersion),cacheAgeMs:null};
    const d=new Float64Array(n*n).fill(Infinity),t=new Float64Array(n*n).fill(Infinity),snapped=new Array(n),known=[],fresh=[];
    const validCache=cache&&cache.identity===identity&&ttl>0&&Date.now()-cache.created<ttl;
    const positions=validCache?new Map(cache.keys.map((k,i)=>[k,i])):new Map();
    if(validCache)diagnostics.cacheAgeMs=Date.now()-cache.created;
    for(let i=0;i<n;i++){
      const old=positions.get(keys[i]);
      if(old===undefined)fresh.push(i);else{known.push(i);snapped[i]={...cache.snapped[old],id:nodes[i].id};}
    }
    for(const i of known)for(const j of known){const a=positions.get(keys[i]),b=positions.get(keys[j]);d[i*n+j]=cache.d[a*cache.keys.length+b];t[i*n+j]=cache.t[a*cache.keys.length+b];diagnostics.reusedCells++;}
    if(!dedicated&&fresh.length){
      const c=nodes.map(coord).join(';'),r=nodes.map(()=>MAX_SNAP).join(';');
      const full=validateMatrix(await request(`${base}/table/v1/driving/${c}?annotations=distance,duration&radiuses=${r}&generate_hints=false`,nodes,signal),nodes);
      d.set(full.d);t.set(full.t);full.snapped.forEach((v,i)=>snapped[i]=v);
      diagnostics.reusedCells=0;diagnostics.networkCells=n*n;onProgress(1,1);
    }else if(dedicated&&fresh.length){
      const all=nodes.map((_,i)=>i),jobs=[];
      function blocks(src,dst){for(let a=0;a<src.length;a+=block)for(let b=0;b<dst.length;b+=block){const ss=src.slice(a,a+block),dd=dst.slice(b,b+block);if(ss.length===1&&dd.length===1&&ss[0]===dd[0]){d[ss[0]*n+dd[0]]=0;t[ss[0]*n+dd[0]]=0;diagnostics.selfCells++;}else jobs.push([ss,dd]);}}
      // Missing directed pairs are disjoint: new -> all, then old -> new.
      blocks(fresh,all);blocks(known,fresh);
      let completed=0;
      for(const [ss,dd] of jobs){
        throwIfAborted(signal);
        const indices=[...new Set([...ss,...dd])],combined=indices.map(i=>nodes[i]),pos=new Map(indices.map((i,k)=>[i,k]));
        const sources=ss.map(i=>pos.get(i)).join(';'),destinations=dd.map(i=>pos.get(i)).join(';');
        const c=combined.map(coord).join(';'),r=combined.map(()=>MAX_SNAP).join(';');
        const q=validateBlock(await request(`${base}/table/v1/driving/${c}?sources=${sources}&destinations=${destinations}&annotations=distance,duration&radiuses=${r}&generate_hints=false`,combined,signal),ss.length,dd.length);
        ss.forEach((i,k)=>addSnap(snapped,i,q.sources[k],nodes[i]));dd.forEach((j,k)=>addSnap(snapped,j,q.destinations[k],nodes[j]));
        for(let i=0;i<ss.length;i++)for(let j=0;j<dd.length;j++){d[ss[i]*n+dd[j]]=q.d[i][j]??Infinity;t[ss[i]*n+dd[j]]=q.t[i][j]??Infinity;diagnostics.networkCells++;}
        onProgress(++completed,jobs.length);
      }
    }else onProgress(0,0);
    throwIfAborted(signal);
    if(snapped.some(x=>!x)||snapped.filter(Boolean).length!==n)throw Error('A selected point was not validated by the road service.');
    for(let i=0;i<n;i++)if(!Number.isFinite(d[i*n+i])||!Number.isFinite(t[i*n+i]))throw Error('Road service returned an invalid self-journey.');
    diagnostics.elapsedMs=Date.now()-start;
    // Snapshot copies prevent callers or transferred Worker buffers altering the cache.
    cache={identity,keys:keys.slice(),d:d.slice(),t:t.slice(),snapped:snapped.map(x=>({...x})),created:validCache&&known.length?cache.created:Date.now()};
    const result=makeMatrix(nodes.map(x=>x.id),d,t,snapped);result.diagnostics=stats();return result;
  }
  async function route(nodes,options={}){
    throwIfAborted(options.signal);
    if(!Array.isArray(nodes)||nodes.length<2||nodes.length>(dedicated?62:MAX_POINTS+1))throw Error('Too many stops in one road-path request.');
    const c=nodes.map(coord).join(';'),r=nodes.map(()=>MAX_SNAP).join(';');
    return validateGeometry(await request(`${base}/route/v1/driving/${c}?geometries=geojson&overview=full&steps=false&alternatives=false&continue_straight=false&radiuses=${r}&generate_hints=false`,nodes,options.signal));
  }
  async function status(options={}){
    if(!dedicated)throw Error('The public demonstration endpoint has no Autori readiness service.');
    return request(`${base}/status`,[],options.signal);
  }
  return {table,route,status,clearCache,stats,limit,dedicated,endpoint:base,dataVersion:String(dataVersion)};
}
// RFC-style quoted cells are accepted; formulas are treated as ordinary text.
function csvRows(text){
  const rows=[];let row=[],cell='',quoted=false,closed=false;
  text=String(text).replace(/^\uFEFF/,'');
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(quoted){if(ch==='"'){if(text[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else cell+=ch;continue;}
    if(ch==='"'){if(cell.trim()||closed)throw Error('Invalid CSV quotation.');quoted=true;cell='';}
    else if(ch===','){row.push(cell.trim());cell='';closed=false;}
    else if(ch==='\r'||ch==='\n'){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(cell.trim());if(row.some(x=>x!==''))rows.push(row);row=[];cell='';closed=false;}
    else{if(closed&&!/\s/.test(ch))throw Error('Unexpected text after a quoted CSV cell.');cell+=ch;}
  }
  if(quoted)throw Error('Unclosed quoted CSV cell.');
  row.push(cell.trim());if(row.some(x=>x!==''))rows.push(row);return rows;
}
function parseDeliveries(text,{max,depots,defaultService=10,days=1,defaultHome='ANY'}){
  const lines=csvRows(text);if(lines.length<2)throw Error('CSV needs a header and at least one row.');
  const header=lines.shift().map(x=>x.toLowerCase()),permitted=['lat','lon','label','name','service','demand','volume','home','priority','day','deadlineday','earliest','latest'];
  if(!header.includes('lat')||!header.includes('lon')||new Set(header).size!==header.length||header.some(x=>!permitted.includes(x))||header.includes('label')&&header.includes('name'))
    throw Error('Use lat,lon and optional label,service,demand,volume,home,priority,day,deadlineDay,earliest,latest headers.');
  if(lines.length>max)throw Error(`Only ${Math.max(0,max)} additional locations fit in this scenario.`);
  const parse=(str,min,max,def,integer=false)=>{
    if(str==null||str===''){if(def===undefined)throw Error('Missing number');return def;}
    const n=Number(str);if(!Number.isFinite(n)||n<min||n>max||integer&&!Number.isInteger(n))throw Error(`Expected a number from ${min} to ${max}`);return n;
  };
  const time=x=>{if(!x)return null;if(x==='24:00')return 1440;if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(x))throw Error('Use HH:MM for time windows');const [h,m]=x.split(':').map(Number);return h*60+m;};
  return lines.map((a,i)=>{
    try{
      if(a.length!==header.length)throw Error('Wrong column count');
      const r=Object.fromEntries(header.map((k,j)=>[k,a[j]]));
      const lat=parse(r.lat,-85,85),lon=parse(r.lon,-180,180),service=parse(r.service,0,240,defaultService,true),demand=parse(r.demand,0,100000,1),volume=parse(r.volume,0,1000000,0),home=r.home||defaultHome,priority=r.priority||'normal',day=parse(r.day,0,days,0,true),deadlineDay=parse(r.deadlineday,0,7,0,true),earliest=time(r.earliest),latest=time(r.latest);
      if(home!=='ANY'&&!depots.includes(home))throw Error('Unknown warehouse');
      if(!['normal','urgent'].includes(priority))throw Error('Priority must be normal or urgent');
      if(earliest!==null&&latest!==null&&earliest>latest)throw Error('Invalid delivery window');
      if(day&&deadlineDay&&day>deadlineDay)throw Error('Required day is later than deadline');
      return {lat,lon,label:(r.label||r.name||'').slice(0,100),service,demand,volume,home,priority,day,deadlineDay,earliest,latest};
    }catch(e){throw Error(`CSV record ${i+2}: ${e.message}`);}
  });
}
// Restores requirements and human decisions, never unverified cached matrices/results.
function parseSavedScenario(raw,{maxPoints=DEDICATED_MAX,maxVehicles=24,maxDayStops=1000}={}){
  const sc=raw?.scenario;
  if(!sc||!Array.isArray(sc.depots)||!Array.isArray(sc.tasks)||!Array.isArray(raw.locations)||!Array.isArray(raw.warehouses))
    throw Error('Use an Autori JSON export containing scenario, warehouses and locations.');
  if(!sc.depots.length||sc.depots.length>6||sc.depots.length+sc.tasks.length>maxPoints)throw Error(`This mode supports 1–6 warehouses and up to ${maxPoints} locations in total.`);
  const number=(x,min,max,name)=>{if(!Number.isFinite(x)||x<min||x>max)throw Error(`Invalid ${name}: expected ${min}–${max}.`);return x;};
  const integer=(x,min,max,name)=>{number(x,min,max,name);if(!Number.isInteger(x))throw Error(`Invalid ${name}: use a whole number.`);return x;};
  const text=(x,def)=>typeof x==='string'?x.slice(0,100):def;
  const dc={speed:30,maxStops:8,capacity:100,maxDrive:90,maxRound:180,departure:480,objective:'distance',defaultService:10,serviceMode:'individual',defaultHome:'ANY',fleetMode:'fixed',maxFleet:12,collab:false,days:1,maxDayStops:Math.min(60,maxDayStops),maxWork:480,roundsPerVehicle:4,reload:5,optimisationLevel:'balanced',loadingMinutes:0,volumeCapacity:null,breakAfterDrive:0,breakMinutes:0,anySupplierConfirmed:false,travelTimeFactor:1},c={...dc},old=sc.config||{};
  for(const [k,min,max] of [['speed',5,100],['maxStops',1,60],['maxDrive',1,1440],['maxRound',1,1440],['departure',0,1439],['defaultService',0,240],['days',1,7],['maxDayStops',1,maxDayStops],['maxWork',1,1440],['roundsPerVehicle',1,8],['reload',0,120],['maxFleet',1,maxVehicles],['loadingMinutes',0,240],['breakAfterDrive',0,1440],['breakMinutes',0,240]])
    if(old[k]!==undefined)c[k]=integer(old[k],min,max,k);
  if(old.capacity!==undefined)c.capacity=number(old.capacity,.000001,100000,'capacity');
  if(old.volumeCapacity!=null)c.volumeCapacity=number(old.volumeCapacity,.000001,1000000,'volumeCapacity');
  if(old.travelTimeFactor!==undefined)c.travelTimeFactor=number(old.travelTimeFactor,1,3,'travelTimeFactor');
  if((c.breakAfterDrive>0)!==(c.breakMinutes>0))throw Error('Set both the driving interval and break duration, or leave both at zero.');
  for(const [k,allowed] of [['objective',['distance','time','drive','rounds','vehicles','days']],['serviceMode',['individual','common']],['fleetMode',['fixed','recommend']],['optimisationLevel',['quick','balanced','thorough']]])
    if(old[k]!==undefined){if(!allowed.includes(old[k]))throw Error(`Invalid ${k}.`);c[k]=old[k];}
  c.collab=old.collab===true;c.anySupplierConfirmed=old.anySupplierConfirmed===true;
  const nodes=[],locs=new Map(raw.locations.map(x=>[x?.id,x])),ware=new Map(raw.warehouses.map(x=>[x?.id,x]));
  if(locs.size!==raw.locations.length||ware.size!==raw.warehouses.length)throw Error('Duplicate saved coordinate IDs.');
  const addPoint=x=>{if(!x||!Number.isFinite(x.lat)||!Number.isFinite(x.lon))throw Error('Missing or invalid saved coordinates.');coord(x);const n={id:nodes.length,lat:x.lat,lon:x.lon,label:`${x.lat.toFixed(5)}, ${x.lon.toFixed(5)}`};nodes.push(n);return n.id;};
  const depots=sc.depots.map(d=>{
    if(!d||typeof d.id!=='string'||!/^W[1-9]\d{0,6}$/.test(d.id))throw Error('Invalid warehouse ID.');
    const open=integer(d.open??0,0,1440,'warehouse opening'),close=integer(d.close??1440,0,1440,'warehouse closing');
    if(open>close)throw Error('A warehouse closes before it opens.');
    return {id:d.id,name:text(d.name,d.id),node:addPoint(ware.get(d.id)),vehicles:integer(d.vehicles,1,maxVehicles,'vehicle count'),open,close,inventory:d.inventory==null?null:number(d.inventory,0,1e9,'warehouse inventory')};
  });
  if(new Set(depots.map(d=>d.id)).size!==depots.length||depots.reduce((a,d)=>a+d.vehicles,0)>maxVehicles)throw Error('Duplicate warehouses or vehicle limit exceeded.');
  const dep=new Set(depots.map(d=>d.id));c.defaultHome=dep.has(old.defaultHome)?old.defaultHome:'ANY';
  const slots=new Set();for(const d of depots)for(let dy=1;dy<=c.days;dy++)for(let v=1;v<=d.vehicles;v++)for(let r=1;r<=c.roundsPerVehicle;r++)slots.add(`${d.id}-D${dy}-V${v}-R${r}`);
  const tasks=sc.tasks.map(t=>{
    if(!t||!dep.has(t.home)&&t.home!=='ANY')throw Error('A saved delivery has an unknown supplier.');
    const id=integer(t.id,1,1e9,'delivery ID'),day=integer(t.day??0,0,c.days,'required day'),deadlineDay=integer(t.deadlineDay??0,0,7,'deadline day'),time=(x,k)=>x==null?null:integer(x,0,1440,k),earliest=time(t.earliest,'earliest time'),latest=time(t.latest,'latest time'),lock=t.lock||'';
    if(earliest!=null&&latest!=null&&earliest>latest)throw Error('Invalid saved delivery window');
    if(day&&deadlineDay&&day>deadlineDay)throw Error('Required day is later than deadline');
    if(lock&&!slots.has(lock))throw Error('A saved locked round is unavailable. Unlock it in the old scenario first.');
    return {id,node:addPoint(locs.get(id)),label:text(t.label,`Delivery ${id}`),home:t.home,share:t.share===true,service:c.serviceMode==='common'?c.defaultService:integer(t.service,0,240,'service duration'),demand:number(t.demand,0,100000,'demand'),volume:number(t.volume??0,0,1000000,'volume'),priority:t.priority==='urgent'?'urgent':'normal',earliest,latest,day,deadlineDay,lock};
  });
  if(new Set(tasks.map(t=>t.id)).size!==tasks.length)throw Error('Duplicate delivery IDs.');
  const map=new Map(tasks.map(t=>[t.id,t])),seen=new Set(),plan={};
  for(const [key,ids] of Object.entries(sc.plan||{})){
    if(!Array.isArray(ids))throw Error('Invalid saved route.');if(!ids.length)continue;
    if(!slots.has(key))throw Error('A saved route refers to an unavailable vehicle or day.');
    plan[key]=ids.map(id=>{const t=map.get(id);if(!t||seen.has(id)||t.lock&&t.lock!==key)throw Error('Unknown, duplicate or incorrectly locked delivery in a saved route.');seen.add(id);return id;});
  }
  function decisions(value,name){
    if(value==null)return {};
    if(typeof value!=='object'||Array.isArray(value))throw Error(`Invalid ${name}.`);
    const out={},assigned=new Set();
    for(const [key,ids] of Object.entries(value)){
      if(!slots.has(key)||!Array.isArray(ids))throw Error(`Invalid ${name} route.`);
      out[key]=ids.map(id=>{const t=map.get(id);if(!t||assigned.has(id)||t.lock&&t.lock!==key)throw Error(`Unknown, duplicate or conflicting delivery in ${name}.`);assigned.add(id);return id;});
    }
    return out;
  }
  const frozenRoutes=decisions(sc.frozenRoutes,'frozen routes'),fixedPrefixes=decisions(sc.fixedPrefixes,'fixed prefixes');
  for(const [key,ids] of Object.entries(fixedPrefixes))if(frozenRoutes[key]&&ids.some((id,i)=>frozenRoutes[key][i]!==id))throw Error('A fixed prefix conflicts with its frozen route.');
  const fixedAssignments=new Map();
  for(const object of [frozenRoutes,fixedPrefixes])for(const [key,ids] of Object.entries(object))for(const id of ids){if(fixedAssignments.has(id)&&fixedAssignments.get(id)!==key)throw Error('A delivery is fixed to different rounds.');fixedAssignments.set(id,key);}
  return {nodes,scenario:{depots,tasks,config:c,plan,frozenRoutes,fixedPrefixes,nextTask:Math.max(0,...tasks.map(t=>t.id))+1,nextDepot:Math.max(...depots.map(d=>Number(d.id.slice(1))))+1}};
}
return {MAX_POINTS,DEDICATED_MAX,BLOCK_SIZE,DEMO_ENDPOINT,coord,signature,endpointURL,validateBlock,validateMatrix,makeMatrix,validateGeometry,client,parseDeliveries,parseSavedScenario,csvRows};
});
