/* Autori practical planner, v0.12 preview. Deterministic constraint-aware heuristic.
   No global optimality certificate; no live-traffic or turn-restriction model. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.AutoriPlanner=api;})(typeof globalThis==='undefined'?this:globalThis,function(){
'use strict';
const EPS=1e-7, MAX_TASKS=60, MAX_DEPOTS=6, MAX_VEHICLES=24, MAX_NODES=8000, MAX_EDGES=20000;
const clone=x=>JSON.parse(JSON.stringify(x));
function distance(a,b){const r=Math.PI/180,d1=(b.lat-a.lat)*r,d2=(b.lon-a.lon)*r;const h=Math.sin(d1/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(d2/2)**2;return 6371000*2*Math.asin(Math.sqrt(Math.min(1,h)));}
function validateGraph(raw){
 if(!raw||!Array.isArray(raw.nodes)||!Array.isArray(raw.edges)||raw.nodes.length<2||raw.nodes.length>MAX_NODES||!raw.edges.length||raw.edges.length>MAX_EDGES)throw Error('Use a road extract with 2–8,000 nodes and at most 20,000 edges.');
 const nodes=raw.nodes.map((n,i)=>{if(!n||!Number.isFinite(n.lat)||!Number.isFinite(n.lon)||Math.abs(n.lat)>85||Math.abs(n.lon)>180)throw Error('Invalid road coordinate.');return {id:i,lat:n.lat,lon:n.lon,label:String(n.label||'Road point').slice(0,100)};});
 const edges=raw.edges.map(e=>{if(!Array.isArray(e)||!Number.isInteger(e[0])||!Number.isInteger(e[1])||!nodes[e[0]]||!nodes[e[1]]||e[0]===e[1]||!Number.isFinite(e[2])||e[2]<=0)throw Error('Invalid road edge.');return [e[0],e[1],e[2]];});
 return {name:String(raw.name||'Imported roads').slice(0,150),nodes,edges,directed:raw.directed===true};
}
function nearest(graph,lat,lon){let best=-1,d=Infinity;for(const n of graph.nodes){const x=distance(n,{lat,lon});if(x<d){best=n.id;d=x;}}return {id:best,metres:d};}
function router(graph){
 const adj=graph.nodes.map(()=>[]);for(const [a,b,w] of graph.edges){adj[a].push([b,w]);if(!graph.directed)adj[b].push([a,w]);}
 const cache=new Map();
 function from(src){if(cache.has(src))return cache.get(src);const d=new Float64Array(adj.length);d.fill(Infinity);const prev=new Int32Array(adj.length);prev.fill(-1);const heap=[];
 function push(v){let i=heap.length;heap.push(v);while(i){const p=(i-1)>>1;if(heap[p][0]<=v[0])break;heap[i]=heap[p];i=p;}heap[i]=v;}
 function pop(){const a=heap[0],v=heap.pop();if(heap.length){let i=0;while(i*2+1<heap.length){let j=i*2+1;if(j+1<heap.length&&heap[j+1][0]<heap[j][0])j++;if(heap[j][0]>=v[0])break;heap[i]=heap[j];i=j;}heap[i]=v;}return a;}
 d[src]=0;push([0,src]);while(heap.length){const [cost,u]=pop();if(cost!==d[u])continue;for(const [v,w] of adj[u]){const n=cost+w;if(n<d[v]){d[v]=n;prev[v]=u;push([n,v]);}}}const result={d,prev};if(cache.size>=100)cache.delete(cache.keys().next().value);cache.set(src,result);return result;}
 function path(a,b){const p=from(a);if(!Number.isFinite(p.d[b]))return [];let v=b,out=[b];while(v!==a){v=p.prev[v];if(v<0)return [];out.push(v);}return out.reverse();}
 return {dist:(a,b)=>from(a).d[b],path};
}
// Operational planner v0.12. Road costs may be asymmetric. All accepted
// changes are re-evaluated against complete vehicle-day schedules.
const DEFAULTS = {days:1, roundsPerVehicle:2, maxStops:20, maxDayStops:1000,
  maxRound:180, maxDrive:120, maxWork:480, departure:480, reload:5,
  capacity:40, speed:30, objective:'distance', fleetMode:'fixed', maxFleet:24,
  optimisationLevel:'balanced', loadingMinutes:0, volumeCapacity:null,
  breakAfterDrive:0, breakMinutes:0};
const OBJECTIVES = new Set(['distance','time','drive','rounds','vehicles','days']);
const LEVELS = {
  quick:{budget:1800, passes:1, repairs:0, seconds:2},
  balanced:{budget:10000, passes:2, repairs:6, seconds:8},
  thorough:{budget:28000, passes:3, repairs:24, seconds:25}
};
const now = () => typeof performance!=='undefined' ? performance.now() : Date.now();
function normalise(s){return {...s, config:{...DEFAULTS,...s.config},
  depots:(s.depots||[]).map(d=>({open:0,close:1440,inventory:null,...d})),
  tasks:(s.tasks||[]).map(t=>({volume:0,deadlineDay:0,service:0,demand:1,
    earliest:null,latest:null,lock:'',day:0,priority:'normal',...t})),
  frozenRoutes:s.frozenRoutes||{}, fixedPrefixes:s.fixedPrefixes||{}};}
function fleet(depots,config={}){
  const out=[],days=config.days||1,trips=config.roundsPerVehicle||1;
  for(let day=1;day<=days;day++) for(const d of depots) for(let vi=1;vi<=d.vehicles;vi++) for(let trip=1;trip<=trips;trip++){
    const group=`${d.id}-D${day}-V${vi}`;
    out.push({id:`${group}-R${trip}`,depot:d.id,day,vehicleIndex:vi,trip,group,
      name:`Day ${day} · ${d.name} · Vehicle ${vi} · Round ${trip}`});
  }
  return out;
}
function validateScenario(raw,{allowEditing=false}={}){
  const errors=[];
  if(!raw||typeof raw!=='object'||!Array.isArray(raw.depots)||!Array.isArray(raw.tasks)) return {valid:false,errors:['A scenario needs warehouse and delivery arrays.']};
  const s=normalise(raw),c=s.config;
  const range=(x,a,b,integer=false)=>Number.isFinite(x)&&x>=a&&x<=b&&(!integer||Number.isInteger(x));
  for(const [key,a,b,int] of [['days',1,7,true],['roundsPerVehicle',1,8,true],['maxStops',1,1000,true],['maxDayStops',1,10000,true],['maxRound',1,1440],['maxDrive',1,1440],['maxWork',1,1440],['departure',0,1439],['reload',0,1440],['loadingMinutes',0,1440],['capacity',0.000001,1e12],['speed',0.000001,1000],['maxFleet',1,MAX_VEHICLES,true],['breakAfterDrive',0,1440],['breakMinutes',0,1440]]) if(!range(c[key],a,b,int)) errors.push(`Invalid setting: ${key}.`);
  if(c.volumeCapacity!==null&&!range(c.volumeCapacity,0.000001,1e12))errors.push('Volume capacity must be positive, or unlimited.');
  if(!OBJECTIVES.has(c.objective))errors.push('Unknown optimisation objective.');
  if(!LEVELS[c.optimisationLevel])errors.push('Unknown optimisation level.');
  if(!['fixed','recommend'].includes(c.fleetMode))errors.push('Choose a fixed or recommended fleet.');
  if((c.breakAfterDrive>0)!==(c.breakMinutes>0))errors.push('Set both the driving interval and break duration, or leave both zero.');
  if(c.timeLimitMs!=null&&!range(c.timeLimitMs,10,120000))errors.push('Search time limit must be between 10 and 120000 milliseconds.');
  if((s.depots.length<1&&!(allowEditing&&!s.tasks.length))||s.depots.length>MAX_DEPOTS)errors.push('Use between one and six warehouses.');
  if(!allowEditing&&!s.tasks.length)errors.push('Add at least one delivery before calculating routes.');
  if(s.tasks.length>1000)errors.push('The current planning limit is 1000 deliveries, subject to road-service limits.');
  const ds=new Set(),ts=new Set();let physical=0;
  for(const d of s.depots){
    if(typeof d.id!=='string'||!d.id||ds.has(d.id))errors.push('Warehouse IDs must be unique nonempty strings.'); ds.add(d.id);
    if(d.node===undefined||d.node===null)errors.push(`${d.name||d.id}: missing road location.`);
    if(!range(d.vehicles,1,MAX_VEHICLES,true))errors.push(`${d.name||d.id}: invalid vehicle count.`);physical+=d.vehicles;
    if(!range(d.open,0,1440)||!range(d.close,0,1440)||d.close<d.open)errors.push(`${d.name||d.id}: invalid opening hours.`);
    if(d.inventory!==null&&!range(d.inventory,0,1e12))errors.push(`${d.name||d.id}: inventory must be nonnegative or unlimited.`);
  }
  if(physical>MAX_VEHICLES)errors.push(`The current limit is ${MAX_VEHICLES} physical vehicles.`);
  for(const t of s.tasks){
    if((typeof t.id!=='number'&&typeof t.id!=='string')||ts.has(t.id))errors.push('Delivery IDs must be unique numbers or strings.');ts.add(t.id);
    if(t.node===undefined||t.node===null)errors.push(`${t.label||t.id}: missing road location.`);
    if(t.home!=='ANY'&&!ds.has(t.home))errors.push(`${t.label||t.id}: select an existing supplier or explicitly allow any supplier.`);
    if(!range(t.service,0,1440)||!range(t.demand,0,1e12)||!range(t.volume,0,1e12))errors.push(`${t.label||t.id}: invalid service time, demand or volume.`);
    if(!range(t.day,0,c.days,true)||!range(t.deadlineDay,0,7,true)||(t.day&&t.deadlineDay&&t.day>t.deadlineDay))errors.push(`${t.label||t.id}: invalid required day or deadline.`);
    if((t.earliest!==null&&!range(t.earliest,0,1440))||(t.latest!==null&&!range(t.latest,0,1440))||(t.earliest!==null&&t.latest!==null&&t.earliest>t.latest))errors.push(`${t.label||t.id}: invalid time window.`);
    if(t.eligibleDepots!=null&&(!Array.isArray(t.eligibleDepots)||!t.eligibleDepots.length||t.eligibleDepots.some(id=>!ds.has(id))))errors.push(`${t.label||t.id}: invalid eligible supplier list.`);
  }
  const allocated=new Map(),routeIds=new Set(fleet(s.depots,c).map(v=>v.id));
  for(const [kind,mapping] of [['frozen route',s.frozenRoutes],['fixed prefix',s.fixedPrefixes]]){
    if(!mapping||typeof mapping!=='object'||Array.isArray(mapping)){errors.push(`Invalid ${kind} mapping.`);continue;}
    for(const [rid,ids] of Object.entries(mapping)){
      if(!routeIds.has(rid)&&c.fleetMode==='fixed')errors.push(`The ${kind} refers to an unavailable round: ${rid}.`);
      if(!Array.isArray(ids)){errors.push(`Invalid ${kind} sequence.`);continue;}
      if(new Set(ids).size!==ids.length)errors.push(`Duplicate delivery in ${kind} ${rid}.`);
      for(const id of ids){if(!ts.has(id))errors.push(`Unknown delivery in ${kind} ${rid}.`);if(allocated.has(id)&&allocated.get(id)!==rid)errors.push('A protected delivery cannot belong to two rounds.');allocated.set(id,rid);}
      if(kind==='fixed prefix'&&s.frozenRoutes[rid]&&!ids.every((id,i)=>s.frozenRoutes[rid][i]===id))errors.push('A fixed prefix conflicts with its frozen route.');
    }
  }
  if(c.fleetMode==='fixed')for(const t of s.tasks)if(t.lock&&!routeIds.has(t.lock))errors.push(`${t.label||t.id}: its locked round is unavailable.`);
  return {valid:!errors.length,errors};
}
function context(raw,rt,collab){
  // The editor must render empty or temporarily contradictory scenarios.
  // Solve entry points validate strictly; preview sanitisation never certifies
  // an invalid edit as feasible and is never applied to a solve input.
  const check=validateScenario(raw,{allowEditing:true}),source={...raw,
    depots:Array.isArray(raw?.depots)?raw.depots:[],tasks:Array.isArray(raw?.tasks)?raw.tasks:[]},s=normalise(source);
  for(const [key,value]of Object.entries(DEFAULTS))if(typeof value==='number'&&!Number.isFinite(s.config[key]))s.config[key]=value;
  if(!Number.isInteger(s.config.days)||s.config.days<1||s.config.days>7)s.config.days=1;
  if(!Number.isInteger(s.config.roundsPerVehicle)||s.config.roundsPerVehicle<1||s.config.roundsPerVehicle>8)s.config.roundsPerVehicle=1;
  for(const d of s.depots)if(!Number.isInteger(d.vehicles)||d.vehicles<1||d.vehicles>MAX_VEHICLES)d.vehicles=1;
  for(const t of s.tasks)for(const key of ['service','demand','volume'])if(!Number.isFinite(t[key]))t[key]=0;
  const tasks=new Map(s.tasks.map(t=>[t.id,t])),depots=new Map(s.depots.map(d=>[d.id,d])),vehicles=fleet(s.depots,s.config),groups=new Map(),protectedTasks=new Map();
  for(const v of vehicles){if(!groups.has(v.group))groups.set(v.group,[]);groups.get(v.group).push(v);}
  for(const [rid,ids] of [...Object.entries(s.frozenRoutes),...Object.entries(s.fixedPrefixes)])if(Array.isArray(ids))for(const id of ids)protectedTasks.set(id,rid);
  return {s,rt,collab,tasks,depots,vehicles,groups,protectedTasks,validationProblems:check.errors,byVehicle:new Map(vehicles.map(v=>[v.id,v]))};
}
function expired(ctx){return !!ctx.control&&now()>ctx.control.deadline;}
function progress(ctx,phase,fraction){if(ctx.control?.progress)ctx.control.progress({phase,fraction});}
function frozen(ctx,rid){return Object.prototype.hasOwnProperty.call(ctx.s.frozenRoutes,rid);}
function prefixLength(ctx,rid){return (ctx.s.fixedPrefixes[rid]||[]).length;}
function protectedTask(ctx,t){return !!t.lock||ctx.protectedTasks.has(t.id);}
function eligible(ctx,t,v){return !!v&&(!t.lock||t.lock===v.id)&&(!ctx.protectedTasks.has(t.id)||ctx.protectedTasks.get(t.id)===v.id)&&(!t.day||t.day===v.day)&&(!t.deadlineDay||v.day<=t.deadlineDay)&&(!t.eligibleDepots||t.eligibleDepots.includes(v.depot))&&(t.home==='ANY'||t.home===v.depot||(ctx.collab&&t.share===true));}
function metrics(ctx,v,ids,start=ctx.s.config.departure,drivingSinceBreak=0){
  const c=ctx.s.config,dp=ctx.depots.get(v.depot),problems=[],stops=[];
  let node=dp.node,metres=0,drive=0,wait=0,service=0,load=0,volume=0,clock=start,breaks=0;
  const fail=reason=>({feasible:false,problems:[...problems,reason],metres:Infinity,drive:Infinity,total:Infinity,load,volume,service,wait,breaks,stops,start,end:Infinity,drivingSinceBreak});
  if(ids.length>c.maxStops)problems.push('stop limit');
  if(frozen(ctx,v.id)){const f=ctx.s.frozenRoutes[v.id];if(ids.length!==f.length||ids.some((id,i)=>id!==f[i]))problems.push('frozen route sequence');}
  if(!(ctx.s.fixedPrefixes[v.id]||[]).every((id,i)=>ids[i]===id))problems.push('fixed route prefix');
  function travel(to){
    const d=ctx.rt.dist(node,to),dt=ctx.rt.minutes?ctx.rt.minutes(node,to):d/(c.speed*1000/60);
    if(!Number.isFinite(d)||!Number.isFinite(dt)||d<0||dt<0)return 'unreachable or invalid road cost';
    if(c.breakAfterDrive>0){
      if(dt>c.breakAfterDrive+EPS)return 'a road leg exceeds the driving interval; no en-route break location is modelled';
      if(drivingSinceBreak+dt>c.breakAfterDrive+EPS){clock+=c.breakMinutes;breaks+=c.breakMinutes;drivingSinceBreak=0;}
    }
    metres+=d;drive+=dt;clock+=dt;drivingSinceBreak+=dt;node=to;return null;
  }
  for(const id of ids){
    const t=ctx.tasks.get(id);if(!t){problems.push('unknown delivery');continue;}
    if(!eligible(ctx,t,v))problems.push('warehouse, day, capability or assignment lock');
    const why=travel(t.node);if(why)return fail(why);
    const w=Math.max(0,(t.earliest??0)-clock);wait+=w;clock+=w;const arrival=clock;clock+=t.service;service+=t.service;load+=t.demand;volume+=t.volume;
    stops.push({id,start:arrival,end:clock,waiting:w});
    if(t.latest!==null&&clock>t.latest+EPS)problems.push(`${t.label||id}: delivery window`);
  }
  if(ids.length){const why=travel(dp.node);if(why)return fail(why==='unreachable or invalid road cost'?'no return road':why);}
  const total=drive+wait+service+breaks;
  if(load>c.capacity+EPS)problems.push('capacity');
  if(c.volumeCapacity!==null&&volume>c.volumeCapacity+EPS)problems.push('volume capacity');
  if(drive>c.maxDrive+EPS)problems.push('driving time per round');
  if(total>c.maxRound+EPS)problems.push('total round time');
  if(ids.length&&(start<dp.open-EPS||clock>dp.close+EPS))problems.push('warehouse opening hours');
  return {feasible:!problems.length,problems,metres,drive,service,wait,breaks,total,load,volume,stops,start,end:clock,drivingSinceBreak};
}
function empty(ctx){return Object.fromEntries(ctx.vehicles.map(v=>[v.id,[]]));}
function protectedSeed(ctx){const p=empty(ctx);for(const [rid,ids] of [...Object.entries(ctx.s.fixedPrefixes),...Object.entries(ctx.s.frozenRoutes)]){if(!ctx.byVehicle.has(rid))throw Error(`Protected round ${rid} is unavailable.`);p[rid]=ids.slice();}return p;}
function groupSchedule(ctx,group,plan){
  const c=ctx.s.config,dp=ctx.depots.get(group[0].depot);let clock=Math.max(c.departure,dp.open),used=0,metres=0,drive=0,service=0,wait=0,total=0,reload=0,loading=0,breaks=0,stops=0,continuousDrive=0;
  const problems=[],routes=[];
  for(const v of group){
    const ids=plan[v.id]||[];
    if(ids.length){if(used){clock+=c.reload;reload+=c.reload;}else{clock+=c.loadingMinutes;loading+=c.loadingMinutes;}}
    const m=metrics(ctx,v,ids,clock,continuousDrive);routes.push({v,ids,m});
    // Even an empty frozen route can have a meaningful constraint violation.
    if(!m.feasible)problems.push(`${v.name}: ${m.problems.join(', ')}`);
    if(!ids.length)continue;
    used++;stops+=ids.length;clock=m.end;continuousDrive=m.drivingSinceBreak;metres+=m.metres;drive+=m.drive;service+=m.service;wait+=m.wait;breaks+=m.breaks;total+=m.total;
  }
  if(used&&clock>Math.min(1440,c.departure+c.maxWork)+EPS)problems.push(`${group[0].name.split(' · Round')[0]}: daily working time`);
  return {routes,metres,drive,service,wait,breaks,total,reload,loading,work:used?clock-c.departure:0,rounds:used,stops,problems,feasible:!problems.length};
}
function dailyCounts(ctx,plan){const counts=Array(ctx.s.config.days+1).fill(0);for(const v of ctx.vehicles)counts[v.day]+=(plan[v.id]||[]).length;return counts;}
function inventoryUsed(ctx,plan){const out=new Map([...ctx.depots.keys()].map(id=>[id,0]));for(const v of ctx.vehicles)for(const id of plan[v.id]||[])out.set(v.depot,out.get(v.depot)+(ctx.tasks.get(id)?.demand||0));return out;}
function allocationProblems(ctx,plan){const out=[],stock=inventoryUsed(ctx,plan);for(const [id,d]of ctx.depots)if(d.inventory!==null&&stock.get(id)>d.inventory+EPS)out.push(`${d.name}: warehouse inventory over the planning horizon`);return out;}
function evaluate(ctx,plan){
  const seen=new Set(),problems=(ctx.validationProblems||[]).slice(),routes=[],days=Array.from({length:ctx.s.config.days},(_,i)=>({day:i+1,stops:0,rounds:0,vehicles:0,work:0}));
  let metres=0,drive=0,service=0,wait=0,total=0,reload=0,loading=0,breaks=0,rounds=0,work=0;const usedVehicles=new Set();
  for(const [rid,ids]of Object.entries(plan||{}))if(!ctx.byVehicle.has(rid)&&(!Array.isArray(ids)||ids.length))problems.push(`Unknown round: ${rid}`);
  for(const group of ctx.groups.values()){
    const q=groupSchedule(ctx,group,plan);
    for(const r of q.routes){for(const id of r.ids){if(seen.has(id))problems.push('duplicate delivery');if(!ctx.tasks.has(id))problems.push('unknown delivery');else seen.add(id);}routes.push(r);}
    problems.push(...q.problems);metres+=q.metres;drive+=q.drive;service+=q.service;wait+=q.wait;breaks+=q.breaks;total+=q.total;reload+=q.reload;loading+=q.loading;work+=q.work;rounds+=q.rounds;
    const d=days[group[0].day-1];d.stops+=q.stops;d.rounds+=q.rounds;d.work+=q.work;if(q.rounds){d.vehicles++;usedVehicles.add(`${group[0].depot}-V${group[0].vehicleIndex}`);}
  }
  for(const d of days)if(d.stops>ctx.s.config.maxDayStops)problems.push(`Day ${d.day}: daily delivery limit`);
  problems.push(...allocationProblems(ctx,plan));
  const backlog=ctx.s.tasks.filter(t=>!seen.has(t.id));for(const t of backlog)if(t.lock||ctx.protectedTasks.has(t.id))problems.push(`${t.label||t.id}: locked or protected but unassigned`);
  return {routes,days,rounds,vehiclesUsed:usedVehicles.size,daysUsed:days.filter(d=>d.rounds).length,metres,drive,service,wait,breaks,total,reload,loading,work,backlog,assigned:seen.size,feasible:!problems.length,complete:!backlog.length&&!problems.length,problems};
}
function validatePlan(s,rt,plan,collab=false){const check=validateScenario(s);if(!check.valid)return check;try{const e=evaluate(context(s,rt,collab),plan);return {valid:e.feasible,complete:e.complete,errors:e.problems,evaluation:e};}catch(e){return {valid:false,errors:[e.message]};}}
function score(ctx,m){const obj=ctx.s.config.objective;return obj==='time'?(m.work??m.total):obj==='drive'?m.drive:m.metres;}
function compare(ctx,a,b){
  if(a.feasible!==b.feasible)return a.feasible?-1:1;
  const urgency=x=>x.backlog.filter(t=>t.priority==='urgent').length;
  if(urgency(a)!==urgency(b))return urgency(a)-urgency(b);
  if(a.backlog.length!==b.backlog.length)return a.backlog.length-b.backlog.length;
  const obj=ctx.s.config.objective,field=obj==='rounds'?'rounds':obj==='vehicles'?'vehiclesUsed':obj==='days'?'daysUsed':null;
  if(field&&a[field]!==b[field])return a[field]-b[field];
  return score(ctx,a)-score(ctx,b)||a.rounds-b.rounds||a.work-b.work||a.daysUsed-b.daysUsed;
}
function availableRounds(ctx,plan,t,only){
  const out=[];for(const group of ctx.groups.values()){let free=false;
    for(const v of group){const used=(plan[v.id]||[]).length>0;if(!eligible(ctx,t,v)||frozen(ctx,v.id))continue;
      if(only){if(v.id===only)out.push(v);continue;}
      if(used||t.lock===v.id)out.push(v);else if(!free){out.push(v);free=true;}
    }
  }return out;
}
function insertions(ctx,plan,t,only){
  const out=[],counts=dailyCounts(ctx,plan),baseCache=new Map(),unused=new Set(),stock=inventoryUsed(ctx,plan);
  for(const v of availableRounds(ctx,plan,t,only)){
    const ids=plan[v.id]||[],dp=ctx.depots.get(v.depot);
    if(ids.length>=ctx.s.config.maxStops||counts[v.day]>=ctx.s.config.maxDayStops||(dp.inventory!==null&&stock.get(v.depot)+t.demand>dp.inventory+EPS))continue;
    const group=ctx.groups.get(v.group);
    if(!only&&!protectedTask(ctx,t)&&!group.some(x=>(plan[x.id]||[]).length)){const k=`${v.day}:${v.depot}`;if(unused.has(k))continue;unused.add(k);}
    let base=baseCache.get(v.group);if(!base){base=groupSchedule(ctx,group,plan);baseCache.set(v.group,base);}
    for(let pos=prefixLength(ctx,v.id);pos<=ids.length;pos++){
      const trial=ids.slice();trial.splice(pos,0,t.id);const q=groupSchedule(ctx,group,{...plan,[v.id]:trial});
      if(q.feasible)out.push({vehicle:v.id,trial,pos,delta:score(ctx,q)-score(ctx,base),opens:ids.length?0:1,day:v.day});
    }
  }
  return out.sort((a,b)=>(ctx.s.config.objective==='rounds'?a.opens-b.opens:0)||a.delta-b.delta||a.day-b.day||a.vehicle.localeCompare(b.vehicle)||a.pos-b.pos);
}
function construct(ctx,rule){
  const plan=protectedSeed(ctx),seeded=new Set(Object.values(plan).flat());let todo=ctx.s.tasks.filter(t=>!seeded.has(t.id));
  while(todo.length){
    if(expired(ctx))break;let selected=null,rank=null;
    for(const t of todo){const opts=insertions(ctx,plan,t);if(!opts.length)continue;
      const regret=opts.length>1?Math.max(0,opts[1].delta-opts[0].delta):1e12;
      const r=[protectedTask(ctx,t)?1:0,t.priority==='urgent'?1:0,ctx.s.config.objective==='rounds'?1-opts[0].opens:0,rule==='regret'?regret:-opts[0].delta,-opts[0].delta,-opts[0].day];
      if(!rank||r.some((v,i)=>v!==rank[i]&&v>rank[i]&&r.slice(0,i).every((x,j)=>x===rank[j]))){rank=r;selected={t,opt:opts[0]};}
    }
    if(!selected)break;plan[selected.opt.vehicle]=selected.opt.trial;todo=todo.filter(t=>t.id!==selected.t.id);
  }return plan;
}
function fastInsert(ctx,plan,t,counts,cache,{usedOnly=false}={}){
  const c=ctx.s.config,rt=ctx.rt,dep=ctx.depots,byDay=new Map(),unused=new Set(),stock=inventoryUsed(ctx,plan);
  for(const v of availableRounds(ctx,plan,t)){
    const dp=dep.get(v.depot);if(counts[v.day]>=c.maxDayStops||(dp.inventory!==null&&stock.get(v.depot)+t.demand>dp.inventory+EPS))continue;
    const ids=plan[v.id]||[];if(ids.length>=c.maxStops||(usedOnly&&!ids.length))continue;
    const group=ctx.groups.get(v.group);if(!protectedTask(ctx,t)&&!group.some(x=>(plan[x.id]||[]).length)){const key=`${v.day}:${v.depot}`;if(unused.has(key))continue;unused.add(key);}
    let base=cache.get(v.group);if(!base){base=groupSchedule(ctx,group,plan);cache.set(v.group,base);}
    const bm=base.routes.find(r=>r.v.id===v.id).m;
    if(bm.load+t.demand>c.capacity+EPS||(c.volumeCapacity!==null&&bm.volume+t.volume>c.volumeCapacity+EPS)||bm.service+t.service>c.maxRound+EPS)continue;
    const dn=dp.node,ns=[dn,...ids.map(id=>ctx.tasks.get(id).node),dn];let candidates=byDay.get(v.day);if(!candidates){candidates=[];byDay.set(v.day,candidates);}
    for(let p=prefixLength(ctx,v.id);p<=ids.length;p++){
      const a=ns[p],b=ns[p+1],x=t.node,aD=rt.dist(a,x),bD=rt.dist(x,b),oldD=ids.length?rt.dist(a,b):0;
      const aT=rt.minutes?rt.minutes(a,x):aD/(c.speed*1000/60),bT=rt.minutes?rt.minutes(x,b):bD/(c.speed*1000/60),oldT=ids.length?(rt.minutes?rt.minutes(a,b):oldD/(c.speed*1000/60)):0;
      if(![aD,bD,oldD,aT,bT,oldT].every(Number.isFinite))continue;
      const drive=bm.drive+aT+bT-oldT;if(drive>c.maxDrive+EPS||drive+bm.service+t.service>c.maxRound+EPS)continue;
      candidates.push({v,p,proxy:(c.objective==='time'||c.objective==='drive')?aT+bT-oldT:aD+bD-oldD,opens:ids.length?0:1});
    }
  }
  let best=null;const order=(a,b)=>(c.objective==='rounds'?a.opens-b.opens:0)||a.delta-b.delta||a.day-b.day||a.vehicle.localeCompare(b.vehicle);
  for(const day of [...byDay.keys()].sort((a,b)=>a-b)){
    const arr=byDay.get(day).sort((a,b)=>(c.objective==='rounds'?a.opens-b.opens:0)||a.proxy-b.proxy||a.v.id.localeCompare(b.v.id)||a.p-b.p);let inspected=0,feasibleHere=false;
    for(const x of arr.slice(0,t.lock?160:320)){
      if(inspected++>=48&&feasibleHere)break;
      const ids=(plan[x.v.id]||[]).slice();ids.splice(x.p,0,t.id);const group=ctx.groups.get(x.v.group),base=cache.get(x.v.group),q=groupSchedule(ctx,group,{...plan,[x.v.id]:ids});
      if(!q.feasible)continue;feasibleHere=true;const candidate={vehicle:x.v.id,group:x.v.group,day,trial:ids,delta:score(ctx,q)-score(ctx,base),opens:x.opens,schedule:q};if(!best||order(candidate,best)<0)best=candidate;
    }
  }return best;
}
function validOld(ctx,old){
  if(!old)return null;const p=empty(ctx),seen=new Set();
  for(const [key,ids]of Object.entries(old))if(!ctx.byVehicle.has(key)&&ids?.length)return null;
  for(const v of ctx.vehicles){for(const id of old[v.id]||[]){if(!ctx.tasks.has(id)||seen.has(id))return null;p[v.id].push(id);seen.add(id);}}
  return evaluate(ctx,p).feasible?p:null;
}
function nearestCost(ctx,t){let best=Infinity;for(const d of ctx.depots.values()){if(t.home!=='ANY'&&t.home!==d.id&&!(ctx.collab&&t.share))continue;if(t.eligibleDepots&&!t.eligibleDepots.includes(d.id))continue;best=Math.min(best,ctx.rt.dist(d.node,t.node)+ctx.rt.dist(t.node,d.node));}return best;}
function fastConstruct(ctx,old,rule='far'){
  let plan=validOld(ctx,old)||protectedSeed(ctx);const assigned=new Set(Object.values(plan).flat()),counts=dailyCounts(ctx,plan),cache=new Map(),todos=ctx.s.tasks.filter(t=>!assigned.has(t.id)),dist=new Map(todos.map(t=>[t.id,nearestCost(ctx,t)]));
  todos.sort((a,b)=>Number(protectedTask(ctx,b))-Number(protectedTask(ctx,a))||Number(b.priority==='urgent')-Number(a.priority==='urgent')||Number(!!b.day)-Number(!!a.day)||(a.day||0)-(b.day||0)||((a.deadlineDay||8)-(b.deadlineDay||8))||((a.latest??1440)-(b.latest??1440))||(rule==='near'?dist.get(a.id)-dist.get(b.id):rule==='service'?b.service-a.service:dist.get(b.id)-dist.get(a.id))||String(a.id).localeCompare(String(b.id),undefined,{numeric:true}));
  // One complete initial construction is allowed to finish even if the soft
  // search budget expires; later neighbourhood search observes the deadline.
  for(const t of todos){const x=fastInsert(ctx,plan,t,counts,cache);if(x){plan[x.vehicle]=x.trial;counts[x.day]++;cache.set(x.group,x.schedule);}}
  return plan;
}
function reversalData(ctx,v,ids){
  const objective=ctx.s.config.objective,fn=objective==='drive'&&ctx.rt.minutes?ctx.rt.minutes:ctx.rt.dist;
  const depot=ctx.depots.get(v.depot).node,nodes=[depot,...ids.map(id=>ctx.tasks.get(id).node),depot],sum=[0],bad=[0];
  for(let i=1;i<ids.length;i++){const reverse=fn(nodes[i+1],nodes[i]),forward=fn(nodes[i],nodes[i+1]);sum[i]=sum[i-1]+(Number.isFinite(reverse)?reverse-forward:0);bad[i]=bad[i-1]+(!Number.isFinite(reverse)?1:0);}
  return {delta(i,j){if(bad[j]-bad[i]>0)return Infinity;return fn(nodes[i],nodes[j+1])+fn(nodes[i+1],nodes[j+2])-fn(nodes[i],nodes[i+1])-fn(nodes[j+1],nodes[j+2])+sum[j]-sum[i];}};
}
function exactRouteOrder(ctx,v,ids){
  if(frozen(ctx,v.id)||ctx.s.config.objective==='time')return null;
  const k=prefixLength(ctx,v.id),fixed=ids.slice(0,k),free=ids.slice(k),n=free.length;if(n<2||n>9)return null;
  const fn=ctx.s.config.objective==='drive'&&ctx.rt.minutes?ctx.rt.minutes:ctx.rt.dist,dn=ctx.depots.get(v.depot).node,start=fixed.length?ctx.tasks.get(fixed.at(-1)).node:dn,nodes=free.map(id=>ctx.tasks.get(id).node),size=1<<n,dp=new Float64Array(size*n),prev=new Int16Array(size*n);dp.fill(Infinity);prev.fill(-1);
  for(let j=0;j<n;j++)dp[(1<<j)*n+j]=fn(start,nodes[j]);
  for(let mask=1;mask<size;mask++)for(let j=0;j<n;j++)if(mask&(1<<j)){
    const old=dp[mask*n+j];if(!Number.isFinite(old))continue;
    for(let k2=0;k2<n;k2++)if(!(mask&(1<<k2))){const nm=mask|(1<<k2),value=old+fn(nodes[j],nodes[k2]);if(value<dp[nm*n+k2]-EPS){dp[nm*n+k2]=value;prev[nm*n+k2]=j;}}
  }
  let last=-1,value=Infinity;for(let j=0;j<n;j++){const x=dp[(size-1)*n+j]+fn(nodes[j],dn);if(x<value){value=x;last=j;}}
  if(last<0)return null;let mask=size-1,order=[];
  while(last>=0){order.push(free[last]);const before=prev[mask*n+last];mask^=1<<last;last=before;}
  return fixed.concat(order.reverse());
}
function improvePlan(ctx,source,{budget=12000,passes=2}={}){
  let p=clone(source),calls=0,accepted=0,screened=0,exactOrders=0;const initial=evaluate(ctx,p);if(!initial.feasible)return {plan:p,calls,accepted,screened,exactOrders};
  const cfg=ctx.s.config,rt=ctx.rt,counts=dailyCounts(ctx,p),cache=new Map([...ctx.groups].map(([k,g])=>[k,groupSchedule(ctx,g,p)]));
  function attempt(patch){
    if(calls>=budget||expired(ctx))return false;
    const changes=Object.entries(patch),gs=new Set(),deltaDays=new Map();
    for(const [id,ids] of changes){const v=ctx.byVehicle.get(id);if(!v)return false;gs.add(v.group);deltaDays.set(v.day,(deltaDays.get(v.day)||0)+ids.length-p[id].length);}
    for(const [day,d] of deltaDays)if(counts[day]+d>cfg.maxDayStops)return false;
    const trial={...p,...patch};if(allocationProblems(ctx,trial).length)return false;
    let oldScore=0,newScore=0,oldRounds=0,newRounds=0;const fresh=new Map();
    for(const key of gs){if(calls>=budget)return false;calls++;const old=cache.get(key),q=groupSchedule(ctx,ctx.groups.get(key),trial);if(!q.feasible)return false;oldScore+=score(ctx,old);newScore+=score(ctx,q);oldRounds+=old.rounds;newRounds+=q.rounds;fresh.set(key,q);}
    let improves=cfg.objective==='rounds'&&newRounds!==oldRounds?newRounds<oldRounds:newScore<oldScore-EPS||(Math.abs(newScore-oldScore)<=EPS&&newRounds<oldRounds);
    if(cfg.objective==='vehicles'||cfg.objective==='days')improves=compare(ctx,evaluate(ctx,trial),evaluate(ctx,p))<-EPS;
    if(!improves)return false;
    Object.assign(p,patch);for(const [day,d] of deltaDays)counts[day]+=d;for(const [key,q] of fresh)cache.set(key,q);accepted++;return true;
  }
  const node=id=>ctx.tasks.get(id).node;
  function proxy(v,ids,t,pos){const d=ctx.depots.get(v.depot).node,a=pos?node(ids[pos-1]):d,b=pos<ids.length?node(ids[pos]):d,x=t.node,m=(cfg.objective==='time'||cfg.objective==='drive')&&rt.minutes?rt.minutes:rt.dist;return m(a,x)+m(x,b)-(ids.length?m(a,b):0);}
  function orderPass(maxCalls){
    const active=ctx.vehicles.filter(v=>p[v.id].length>1&&!frozen(ctx,v.id)),per=Math.max(1,Math.floor(maxCalls/Math.max(1,active.length)));
    for(const v of active){if(expired(ctx))break;let ids=p[v.id];const cap=Math.min(budget,calls+per),exact=exactRouteOrder(ctx,v,ids);
      if(exact){exactOrders++;if(attempt({[v.id]:exact}))ids=p[v.id];}
      let rev=reversalData(ctx,v,ids);
      for(let i=prefixLength(ctx,v.id);i<ids.length&&calls<cap&&!expired(ctx);i++)for(let j=i+1;j<ids.length&&calls<cap;j++){
        // Unlike symmetric 2-opt, this includes EVERY reversed internal arc.
        // A positive exact distance/driving delta cannot improve that objective
        // when task assignments, route count and active vehicles are unchanged.
        if(cfg.objective!=='time'&&rev.delta(i,j)>EPS){screened++;continue;}
        const a=ids.slice();a.splice(i,j-i+1,...ids.slice(i,j+1).reverse());if(attempt({[v.id]:a})){ids=p[v.id];rev=reversalData(ctx,v,ids);}
      }
    }
  }
  orderPass(Math.floor(budget*.30));
  for(let pass=0;pass<passes&&calls<budget&&!expired(ctx);pass++){
    const before=accepted,active=ctx.vehicles.filter(v=>p[v.id].length&&!frozen(ctx,v.id)),tasks=active.flatMap(v=>p[v.id].map(id=>({id,v})));
    for(const {id,v} of tasks){
      if(calls>=budget||expired(ctx))break;const t=ctx.tasks.get(id);if(protectedTask(ctx,t)||!p[v.id].includes(id))continue;
      const from=p[v.id].filter(x=>x!==id),choices=[];
      // Intra-route relocate is distinct from sequence reversal on directed roads.
      for(let pos=prefixLength(ctx,v.id);pos<=from.length;pos++){const trial=from.slice();trial.splice(pos,0,id);if(trial.some((x,i)=>x!==p[v.id][i])&&attempt({[v.id]:trial}))break;}
      for(const w of active){if(w.id===v.id||!eligible(ctx,t,w)||p[w.id].length>=cfg.maxStops)continue;if(v.day!==w.day&&counts[w.day]>=cfg.maxDayStops)continue;
        const ids=p[w.id];let best=Infinity,pos=0;for(let j=prefixLength(ctx,w.id);j<=ids.length;j++){const x=proxy(w,ids,t,j);if(x<best){best=x;pos=j;}}if(Number.isFinite(best))choices.push({w,pos,best});
      }
      choices.sort((a,b)=>a.best-b.best||a.w.id.localeCompare(b.w.id));
      for(const {w,pos} of choices.slice(0,cfg.optimisationLevel==='thorough'?12:6)){const ids=p[w.id].slice();ids.splice(pos,0,id);const remove=p[v.id].filter(x=>x!==id);if(attempt({[v.id]:remove,[w.id]:ids}))break;}
    }
    const occupied=ctx.vehicles.filter(v=>p[v.id].length&&!frozen(ctx,v.id));
    for(let i=0;i<occupied.length&&calls<budget&&!expired(ctx);i++){
      const a=occupied[i];for(let j=i+1;j<occupied.length&&j<=i+8&&calls<budget;j++){
        const b=occupied[j];let done=false;
        for(const x of p[a.id].slice(prefixLength(ctx,a.id),prefixLength(ctx,a.id)+8)){
          if(done||calls>=budget)break;const tx=ctx.tasks.get(x);if(protectedTask(ctx,tx)||!eligible(ctx,tx,b))continue;
          for(const y of p[b.id].slice(prefixLength(ctx,b.id),prefixLength(ctx,b.id)+8)){
            if(calls>=budget)break;const ty=ctx.tasks.get(y);if(protectedTask(ctx,ty)||!eligible(ctx,ty,a))continue;
            if(attempt({[a.id]:p[a.id].map(k=>k===x?y:k),[b.id]:p[b.id].map(k=>k===y?x:k)})){done=true;break;}
          }
        }
      }
    }
    if(accepted===before)break;
  }
  orderPass(budget-calls);return {plan:p,calls,accepted,screened,exactOrders};
}
function refineRoute(ctx,v,ids,plan){
  if(frozen(ctx,v.id))return ids.slice();
  const basePlan=plan||{...protectedSeed(ctx),[v.id]:ids};let current=ids.slice();
  const group=ctx.groups.get(v.group);let best=groupSchedule(ctx,group,{...basePlan,[v.id]:current});
  if(!best.feasible)return current;
  function consider(candidate){const q=groupSchedule(ctx,group,{...basePlan,[v.id]:candidate});if(q.feasible&&score(ctx,q)<score(ctx,best)-EPS){current=candidate;best=q;return true;}return false;}
  const exact=exactRouteOrder(ctx,v,current);if(exact)consider(exact);
  for(let pass=0;pass<3;pass++){
    let changed=false;
    for(let i=prefixLength(ctx,v.id);i<current.length;i++)for(let j=i+1;j<current.length;j++){
      const a=current.slice();a.splice(i,j-i+1,...current.slice(i,j+1).reverse());if(consider(a))changed=true;
    }
    if(!changed)break;
  }
  return current;
}
function bestOf(ctx,plans){let best=null;for(const p of plans){const e=evaluate(ctx,p);if(!best||compare(ctx,e,best.evaluation)<0)best={plan:p,evaluation:e};}return best;}
function rng(seed){let x=seed>>>0;return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};}
function destroyRepair(ctx,start,iterations){
  let best=start,current=start,calls=0,accepted=0,screened=0,exactOrders=0,completed=0;const weights=[1,1,1,1],uses=[0,0,0,0],wins=[0,0,0,0],random=rng(731+ctx.s.tasks.length*97);
  const cost=(a,b)=>ctx.s.config.objective==='drive'&&ctx.rt.minutes?ctx.rt.minutes(a,b):ctx.rt.dist(a,b);
  for(let iter=0;iter<iterations&&!expired(ctx);iter++){
    progress(ctx,'Improving route groups',.55+.35*iter/Math.max(1,iterations));
    const slots=[];for(const v of ctx.vehicles)if(!frozen(ctx,v.id))for(const id of current.plan[v.id]||[]){const t=ctx.tasks.get(id);if(!protectedTask(ctx,t))slots.push({id,v,node:t.node});}
    if(slots.length<2)break;
    let x=random()*weights.reduce((a,b)=>a+b,0),op=0;while(op<weights.length-1&&x>=weights[op])x-=weights[op++];uses[op]++;
    const removeCount=Math.min(slots.length,Math.max(2,Math.min(48,Math.ceil(slots.length*(.08+.14*random()))))),seed=slots[Math.floor(random()*slots.length)];
    const ranked=slots.map((a,i)=>{
      let value;
      if(op===0){const ids=current.plan[a.v.id],pos=ids.indexOf(a.id),dn=ctx.depots.get(a.v.depot).node,left=pos?ctx.tasks.get(ids[pos-1]).node:dn,right=pos+1<ids.length?ctx.tasks.get(ids[pos+1]).node:dn;value=-(cost(left,a.node)+cost(a.node,right)-cost(left,right));}
      else if(op===1)value=cost(seed.node,a.node)+cost(a.node,seed.node);
      else if(op===2)value=a.v.id===seed.v.id?Math.abs(current.plan[a.v.id].indexOf(a.id)-current.plan[seed.v.id].indexOf(seed.id)):1e12+i;
      else value=random();return {a,value};
    }).sort((a,b)=>a.value-b.value||String(a.a.id).localeCompare(String(b.a.id)));
    const remove=new Set(ranked.slice(0,removeCount).map(x=>x.a.id)),partial=Object.fromEntries(Object.entries(current.plan).map(([k,ids])=>[k,ids.filter(id=>!remove.has(id))]));
    const candidate=fastConstruct(ctx,partial,iter%3===0?'near':iter%3===1?'far':'service'),refined=improvePlan(ctx,candidate,{budget:ctx.s.tasks.length>300?1000:1800,passes:1});
    calls+=refined.calls;screened+=refined.screened;exactOrders+=refined.exactOrders;
    const result=bestOf(ctx,[candidate,refined.plan]),improved=compare(ctx,result.evaluation,best.evaluation)<-EPS;completed++;
    if(improved){best=result;current=result;accepted++;wins[op]++;weights[op]=.85*weights[op]+.15*5;}
    else{
      weights[op]=.85*weights[op]+.15;
      const a=result.evaluation,b=best.evaluation,sameCoverage=a.feasible&&a.assigned===b.assigned&&a.backlog.filter(t=>t.priority==='urgent').length===b.backlog.filter(t=>t.priority==='urgent').length;
      // Controlled exploration retains a separate, never-worsened incumbent.
      if(sameCoverage&&score(ctx,a)<=score(ctx,b)*(1+.02*(1-iter/Math.max(1,iterations)))&&random()<.3)current=result;else current=best;
    }
  }
  return {...best,calls,accepted,screened,exactOrders,iterations:completed,operators:{uses,wins,weights}};
}
// A necessary resource cut for a retained-incumbent repair. The selected
// rounds keep all of their formerly served tasks between them, plus taskIds.
// This does not certify scheduling feasibility or a minimum physical fleet.
function repairCapacityCertificate(ctx,plan,taskIds,routeIds){
  const served=new Set(Object.values(plan).flat());
  if(new Set(taskIds).size!==taskIds.length||taskIds.some(id=>served.has(id)))throw Error('Repair certificate additions must be distinct, currently unserved deliveries.');
  const requiredTasks=taskIds.map(id=>ctx.tasks.get(id));if(requiredTasks.some(t=>!t))throw Error('Unknown delivery in repair certificate.');
  const selected=new Set(routeIds||ctx.vehicles.map(v=>v.id)),rounds=ctx.vehicles.filter(v=>selected.has(v.id)&&!frozen(ctx,v.id));
  const dimensions=[['demand',ctx.s.config.capacity],['stops',ctx.s.config.maxStops],['service',ctx.s.config.maxRound]];
  if(ctx.s.config.volumeCapacity!==null)dimensions.push(['volume',ctx.s.config.volumeCapacity]);
  const residuals=rounds.map(v=>{
    const tasks=(plan[v.id]||[]).map(id=>ctx.tasks.get(id));if(tasks.some(t=>!t))throw Error('Unknown served delivery in repair certificate.');
    const values={};for(const [field,limit]of dimensions)values[field]=Math.max(0,limit-(field==='stops'?tasks.length:tasks.reduce((a,t)=>a+t[field],0)));
    return {routeId:v.id,...values};
  });
  const byResource={},required={},available={};let minimum=0,sufficient=true;
  for(const [field]of dimensions){
    const need=field==='stops'?requiredTasks.length:requiredTasks.reduce((a,t)=>a+t[field],0),values=residuals.map(x=>x[field]).sort((a,b)=>b-a);let sum=0,k=0;
    while(sum+EPS<need&&k<values.length)sum+=values[k++];
    required[field]=need;available[field]=values.reduce((a,b)=>a+b,0);byResource[field]=sum+EPS>=need?k:null;
    if(byResource[field]===null)sufficient=false;else minimum=Math.max(minimum,k);
  }
  return {minimumAffectedRoutes:sufficient?minimum:null,scopeRoutes:rounds.length,aggregateSufficient:sufficient,
    minimumByResource:byResource,required,available,residuals,
    scope:'Only these editable declared rounds may exchange tasks; all previously served tasks must remain served. Necessary resource bounds only.'};
}
function repairBacklog(ctx,start,options={}){
  const initial=start?.plan?start:{plan:start,evaluation:evaluate(ctx,start)},level=ctx.s.config.optimisationLevel;
  const started=now(),remaining=ctx.control?Math.max(0,ctx.control.deadline-started):Infinity;
  const cap=Number.isFinite(options.budgetMs)?Math.max(0,options.budgetMs):(level==='thorough'?700:200);
  const deadline=Math.min(started+cap,ctx.control?.deadline??Infinity),nodeLimit=Math.min(30000,Math.max(1,options.maxNodes||(level==='thorough'?6000:1600)));
  const maxMoved=Math.min(7,Math.max(0,options.maxMoved??(level==='thorough'?5:3))),maxAffected=Math.min(12,Math.max(1,options.maxRoutes||(level==='thorough'?7:5)));
  const width=Math.min(40,Math.max(1,options.beamWidth||(level==='thorough'?18:10))),poolLimit=Math.min(24,Math.max(maxAffected,options.poolRoutes||(level==='thorough'?16:10)));
  const counters={enabled:true,attempted:0,rescued:0,affectedRoutes:0,routeIds:[],candidatesPruned:0,nodes:0,checkedGroups:0,elapsedMs:0,budgetReached:false,status:'no-improvement',certificates:[]};
  let best={plan:clone(initial.plan),evaluation:evaluate(ctx,initial.plan)};
  const finish=status=>{counters.status=status;counters.elapsedMs=now()-started;counters.budgetReached=now()>=deadline||counters.nodes>=nodeLimit;return {...best,capacityRepair:counters};};
  if(!best.evaluation.feasible)return finish('invalid-incumbent');
  if(!best.evaluation.backlog.length)return finish('skipped-complete');
  if(!remaining||cap===0)return finish('budget-limited');
  const c=ctx.s.config,travel=(c.objective==='time'||c.objective==='drive')&&ctx.rt.minutes?ctx.rt.minutes:ctx.rt.dist,allTouched=new Set();
  const stopped=()=>now()>=deadline||counters.nodes>=nodeLimit;
  const initialIds=new Set(Object.values(best.plan).flat());
  const node=id=>ctx.tasks.get(id).node;
  const pendingPressure=state=>state.pending.reduce((sum,id)=>{const t=ctx.tasks.get(id);return sum+t.demand/c.capacity+(c.volumeCapacity===null?0:t.volume/c.volumeCapacity)+t.service/Math.max(1,c.maxRound);},0);
  const branchOrder=(a,b)=>a.pending.length-b.pending.length||pendingPressure(a)-pendingPressure(b)||a.delta-b.delta||a.touched.size-b.touched.size;
  function value(v,ids,t,pos){const d=ctx.depots.get(v.depot).node,a=pos?node(ids[pos-1]):d,b=pos<ids.length?node(ids[pos]):d;return travel(a,t.node)+travel(t.node,b)-(ids.length?travel(a,b):0);}
  function load(ids){let demand=0,volume=0,service=0;for(const id of ids){const t=ctx.tasks.get(id);demand+=t.demand;volume+=t.volume;service+=t.service;}return {demand,volume,service,stops:ids.length};}
  function enough(removal,deficit){return removal.demand+EPS>=deficit.demand&&removal.volume+EPS>=deficit.volume&&removal.stops>=deficit.stops&&removal.service+EPS>=deficit.service;}
  function poolFor(target,plan){
    const scored=ctx.vehicles.filter(v=>!frozen(ctx,v.id)).map(v=>{
      const ids=plan[v.id]||[],l=load(ids);let proximity=Infinity;
      if(eligible(ctx,target,v))for(let pos=prefixLength(ctx,v.id);pos<=ids.length;pos++)proximity=Math.min(proximity,value(v,ids,target,pos));
      const spare=(c.capacity-l.demand)/c.capacity+(c.volumeCapacity===null?0:(c.volumeCapacity-l.volume)/c.volumeCapacity)+(c.maxStops-l.stops)/c.maxStops;
      return {v,proximity,spare};
    });
    const near=scored.slice().sort((a,b)=>a.proximity-b.proximity||a.v.id.localeCompare(b.v.id)),slack=scored.slice().sort((a,b)=>b.spare-a.spare||a.v.id.localeCompare(b.v.id)),chosen=[];
    // Include both road-near rounds and capacity-rich receivers. Ranking is a
    // heuristic, never a proof that omitted rounds cannot help.
    for(let i=0;chosen.length<poolLimit&&i<scored.length;i++)for(const a of [near[i],slack[i]])if(a&&!chosen.some(x=>x.id===a.v.id))chosen.push(a.v);
    return chosen.slice(0,poolLimit);
  }
  const todo=best.evaluation.backlog.slice().sort((a,b)=>Number(b.priority==='urgent')-Number(a.priority==='urgent')||(a.deadlineDay||8)-(b.deadlineDay||8)||b.demand-a.demand||String(a.id).localeCompare(String(b.id),undefined,{numeric:true}));
  for(const target of todo.slice(0,level==='thorough'?20:10)){
    if(stopped())break;
    if(!best.evaluation.backlog.some(t=>t.id===target.id))continue;
    counters.attempted++;
    const certificate=repairCapacityCertificate(ctx,best.plan,[target.id]);
    counters.certificates.push({taskId:target.id,minimumAffectedRoutes:certificate.minimumAffectedRoutes,scopeRoutes:certificate.scopeRoutes,aggregateSufficient:certificate.aggregateSufficient,scope:certificate.scope});
    if(!certificate.aggregateSufficient||certificate.minimumAffectedRoutes>maxAffected||target.demand>c.capacity+EPS||(c.volumeCapacity!==null&&target.volume>c.volumeCapacity+EPS)||target.service>c.maxRound+EPS){counters.candidatesPruned++;continue;}
    const base=best.plan,pool=poolFor(target,base),poolIds=pool.map(v=>v.id),scope=repairCapacityCertificate(ctx,base,[target.id],poolIds);
    if(!scope.aggregateSufficient||scope.minimumAffectedRoutes>maxAffected||!pool.some(v=>eligible(ctx,target,v))){counters.candidatesPruned++;continue;}
    const visited=new Set(),layers=Array.from({length:maxMoved+1},()=>[]);
    layers[0].push({plan:base,pending:[target.id],placed:new Set(),touched:new Set(),removed:0,delta:0});
    let candidate=null,goals=0;
    for(let moved=0;moved<=maxMoved&&!stopped();moved++){
      // Direct pending insertions can stay in this layer; displaced tasks go
      // to later layers. Every previously inserted pending task is protected
      // from repeated ejection along this path, bounding cycles.
      const layer=layers[moved];
      while(layer.length&&!stopped()){
        layer.sort(branchOrder);
        const state=layer.shift();counters.nodes++;
        if(!state.pending.length){
          const ev=evaluate(ctx,state.plan),served=new Set(Object.values(state.plan).flat());
          if(ev.feasible&&[...initialIds].every(id=>served.has(id))&&served.has(target.id)&&compare(ctx,ev,best.evaluation)<0){
            if(!candidate||compare(ctx,ev,candidate.evaluation)<0)candidate={plan:state.plan,evaluation:ev};
            if(++goals>=3)break;
          }continue;
        }
        const pending=state.pending.slice().sort((a,b)=>{
          const x=ctx.tasks.get(a),y=ctx.tasks.get(b),ex=pool.filter(v=>eligible(ctx,x,v)).length,ey=pool.filter(v=>eligible(ctx,y,v)).length;
          return ex-ey||y.demand-x.demand||y.volume-x.volume||String(a).localeCompare(String(b),undefined,{numeric:true});
        }),tid=pending[0],t=ctx.tasks.get(tid),rest=pending.slice(1);
        const opts=[];
        for(const v of pool){
          if(stopped())break;if(!eligible(ctx,t,v))continue;
          const touched=new Set(state.touched);touched.add(v.id);if(touched.size>maxAffected){counters.candidatesPruned++;continue;}
          const ids=state.plan[v.id]||[],l=load(ids),deficit={demand:Math.max(0,l.demand+t.demand-c.capacity),volume:c.volumeCapacity===null?0:Math.max(0,l.volume+t.volume-c.volumeCapacity),stops:Math.max(0,ids.length+1-c.maxStops),service:Math.max(0,l.service+t.service-c.maxRound)};
          const canMove=ids.slice(prefixLength(ctx,v.id)).filter(id=>!protectedTask(ctx,ctx.tasks.get(id))&&!state.placed.has(id)&&pool.some(w=>w.id!==v.id&&eligible(ctx,ctx.tasks.get(id),w)));
          const excess=id=>{const x=ctx.tasks.get(id);return Math.max(0,x.demand-deficit.demand)/c.capacity+(c.volumeCapacity===null?0:Math.max(0,x.volume-deficit.volume)/c.volumeCapacity)+Math.max(0,x.service-deficit.service)/Math.max(1,c.maxRound);};
          canMove.sort((a,b)=>excess(a)-excess(b)||String(a).localeCompare(String(b),undefined,{numeric:true}));
          const ejections=[];
          if(enough({demand:0,volume:0,service:0,stops:0},deficit))ejections.push([]);
          if(moved<maxMoved){
            for(const id of canMove){const x=ctx.tasks.get(id);if(enough({...x,stops:1},deficit))ejections.push([id]);else counters.candidatesPruned++;}
            if(moved+2<=maxMoved){const lim=Math.min(canMove.length,level==='thorough'?22:12);for(let i=0;i<lim;i++)for(let j=i+1;j<lim;j++){
              const a=ctx.tasks.get(canMove[i]),b=ctx.tasks.get(canMove[j]);
              if(enough({demand:a.demand+b.demand,volume:a.volume+b.volume,service:a.service+b.service,stops:2},deficit))ejections.push([a.id,b.id]);else counters.candidatesPruned++;
            }}
          }
          ejections.sort((a,b)=>a.length-b.length||a.reduce((s,id)=>s+excess(id),0)-b.reduce((s,id)=>s+excess(id),0));
          for(const remove of ejections.slice(0,level==='thorough'?40:18)){
            if(stopped())break;
            const stripped=ids.filter(id=>!remove.includes(id)),positions=[];
            for(let pos=prefixLength(ctx,v.id);pos<=stripped.length;pos++){const proxy=value(v,stripped,t,pos);if(Number.isFinite(proxy))positions.push({pos,proxy});}
            positions.sort((a,b)=>a.proxy-b.proxy||a.pos-b.pos);
            let acceptedPositions=0;
            for(const {pos} of positions.slice(0,level==='thorough'?8:4)){
              if(stopped())break;
              const order=stripped.slice();order.splice(pos,0,tid);const next={...state.plan,[v.id]:order},counts=dailyCounts(ctx,next);
              if(counts[v.day]>c.maxDayStops||allocationProblems(ctx,next).length){counters.candidatesPruned++;continue;}
              counters.checkedGroups++;const q=groupSchedule(ctx,ctx.groups.get(v.group),next);
              if(!q.feasible){counters.candidatesPruned++;continue;}
              const left=rest.concat(remove),placed=new Set(state.placed);placed.add(tid);
              const identity=JSON.stringify([left.slice().sort((a,b)=>String(a).localeCompare(String(b))),poolIds.map(rid=>next[rid]),[...placed].sort((a,b)=>String(a).localeCompare(String(b)))]);
              if(visited.has(identity)){counters.candidatesPruned++;continue;}visited.add(identity);
              // Only affected vehicle-day work is needed to rank a branch.
              const old=groupSchedule(ctx,ctx.groups.get(v.group),state.plan),delta=state.delta+score(ctx,q)-score(ctx,old);
              opts.push({plan:next,pending:left,placed,touched,removed:moved+remove.length,delta});
              if(++acceptedPositions>=2)break;
            }
          }
        }
        opts.sort((a,b)=>a.removed-b.removed||branchOrder(a,b));
        // Bounded beams are a computational choice, not an exact-search claim.
        for(const next of opts.slice(0,width)){
          const dest=layers[next.removed];dest.push(next);
          if(dest.length>width*3){dest.sort(branchOrder);dest.length=width*3;}
        }
      }
      if(candidate)break;
    }
    if(candidate){
      const before=best;best=candidate;counters.rescued+=best.evaluation.assigned-before.evaluation.assigned;
      for(const v of ctx.vehicles)if(JSON.stringify(base[v.id])!==JSON.stringify(best.plan[v.id]))allTouched.add(v.id);
      progress(ctx,'Repacking several routes to recover deliveries',options.progressFraction??.52);
    }
  }
  counters.routeIds=[...allTouched];counters.affectedRoutes=allTouched.size;
  return finish(counters.rescued?'improved':stopped()?'budget-limited':'no-improvement');
}

function optimise(ctx,old){
  const check=validateScenario(ctx.s);if((ctx.validationProblems||[]).length||!check.valid)throw Error([...(ctx.validationProblems||[]),...check.errors].join(' '));
  const level=LEVELS[ctx.s.config.optimisationLevel]||LEVELS.balanced,ownControl=!ctx.control;
  if(ownControl)ctx.control={started:now(),deadline:now()+(ctx.s.config.timeLimitMs||level.seconds*1000)};
  const enabled=ctx.s.config.optimisationLevel!=='quick'&&ctx.control.capacityRepair!==false;
  const repairCap=ctx.s.config.optimisationLevel==='thorough'?700:200,stages=[];let repairSpent=0;
  const record=(plan,lineage=[])=>({plan,evaluation:evaluate(ctx,plan),lineage});
  const choose=records=>records.reduce((best,candidate)=>!best||compare(ctx,candidate.evaluation,best.evaluation)<0?candidate:best,null);
  function repairCandidate(candidate,source){
    const budgetMs=Math.min(Math.max(0,repairCap-repairSpent),Math.max(0,ctx.control.deadline-now())*.5);
    const repaired=repairBacklog(ctx,candidate,{budgetMs,progressFraction:source==='supplied-incumbent'?.25:.52}),stats=repaired.capacityRepair;
    stages.push({...stats,source,beforeAssigned:candidate.evaluation.assigned,afterAssigned:repaired.evaluation.assigned,selected:false});repairSpent+=stats.elapsedMs;
    if(compare(ctx,repaired.evaluation,candidate.evaluation)<0)return {...repaired,lineage:candidate.lineage.concat(stages.length-1)};
    return candidate;
  }
  const valid=validOld(ctx,old),candidates=[];progress(ctx,'Building feasible routes',.15);
  if(valid){
    const supplied=record(valid);candidates.push(supplied);let retained=supplied;
    // Coverage alone does not measure repairability. A different construction
    // can serve more tasks yet destroy an incumbent's short ejection chain.
    // Explore that useful incumbent before competing construction changes it.
    if(enabled&&!supplied.evaluation.complete&&!expired(ctx)){
      progress(ctx,'Repairing the supplied plan before reconstruction',.20);
      retained=repairCandidate(supplied,'supplied-incumbent');candidates.push(retained);
    }
    if(!expired(ctx)||!enabled)candidates.push(record(fastConstruct(ctx,retained.plan,'far'),retained.lineage));
  }
  // With a valid incumbent we can return it on timeout; without one retain
  // the existing guarantee that one initial construction is allowed to finish.
  if(!expired(ctx)||!candidates.length)candidates.push(record(fastConstruct(ctx,null,'far')));
  if(ctx.s.config.optimisationLevel!=='quick'&&!expired(ctx))candidates.push(record(fastConstruct(ctx,null,'near')));
  if(ctx.s.tasks.length<=45&&ctx.s.config.optimisationLevel!=='quick'&&!expired(ctx))candidates.push(record(construct(ctx,'regret')));
  if(ctx.s.config.optimisationLevel==='thorough'&&!expired(ctx))candidates.push(record(fastConstruct(ctx,null,'service')));
  let best=choose(candidates),before=best.evaluation;progress(ctx,'Checking directed route changes',.40);
  const refined=improvePlan(ctx,best.plan,{budget:level.budget,passes:level.passes});best=choose([best,record(refined.plan,best.lineage)]);
  if(!expired(ctx))best=choose([best,record(fastConstruct(ctx,best.plan),best.lineage)]);
  if(enabled)best=repairCandidate(best,'selected-construction');
  const repaired=destroyRepair(ctx,best,level.repairs);best=choose([best,record(repaired.plan,best.lineage)]);
  const lineage=new Set(best.lineage),chosenRoutes=new Set();
  const capacityRepair={enabled,attempted:0,rescued:0,searchRescued:0,affectedRoutes:0,routeIds:[],candidatesPruned:0,nodes:0,checkedGroups:0,elapsedMs:0,budgetReached:false,status:enabled?'no-improvement':'disabled',certificates:[],stages};
  for(let i=0;i<stages.length;i++){
    const stage=stages[i];stage.selected=lineage.has(i);
    for(const field of ['attempted','candidatesPruned','nodes','checkedGroups','elapsedMs'])capacityRepair[field]+=stage[field];
    capacityRepair.searchRescued+=stage.rescued;capacityRepair.budgetReached||=stage.budgetReached;
    capacityRepair.certificates.push(...stage.certificates.map(cut=>({...cut,source:stage.source})));
    if(stage.selected){capacityRepair.rescued+=stage.rescued;for(const id of stage.routeIds)chosenRoutes.add(id);}
  }
  capacityRepair.routeIds=[...chosenRoutes];capacityRepair.affectedRoutes=chosenRoutes.size;
  if(enabled)capacityRepair.status=capacityRepair.rescued?'improved':capacityRepair.searchRescued?'alternate-improved':stages.length&&stages.every(x=>x.status==='skipped-complete')?'skipped-complete':capacityRepair.budgetReached?'budget-limited':'no-improvement';
  const search={capacityRepair,level:ctx.s.config.optimisationLevel,beforeAssigned:before.assigned,afterAssigned:best.evaluation.assigned,beforeMetres:before.metres,beforeWork:before.work,beforeRounds:before.rounds,afterMetres:best.evaluation.metres,afterWork:best.evaluation.work,afterRounds:best.evaluation.rounds,checkedGroups:refined.calls+repaired.calls,accepted:refined.accepted+repaired.accepted,screenedReversals:refined.screened+repaired.screened,exactRouteOrders:refined.exactOrders+repaired.exactOrders,repairIterations:repaired.iterations,operators:repaired.operators,elapsedMs:now()-ctx.control.started,budgetReached:expired(ctx),softBudgetMs:ctx.control.deadline-ctx.control.started};
  progress(ctx,'Validating the plan',.96);if(ownControl)delete ctx.control;return {plan:best.plan,evaluation:best.evaluation,search};
}
function optimiseLarge(ctx,old){return optimise(ctx,old);}
function standalone(ctx,t,d,day){
  const v={id:`${d.id}-D${day}-V1-R1`,depot:d.id,day,vehicleIndex:1,trip:1};if(protectedTask(ctx,t)||!eligible(ctx,t,v))return null;
  const m=metrics(ctx,v,[t.id],Math.max(ctx.s.config.departure,d.open)+ctx.s.config.loadingMinutes);
  return m.feasible&&m.end<=Math.min(1440,ctx.s.config.departure+ctx.s.config.maxWork)+EPS&&(d.inventory===null||t.demand<=d.inventory+EPS)?m:null;
}
function requiredVehicles(s,d){
  const ids=[...s.tasks.map(t=>t.lock).filter(Boolean),...Object.keys(s.frozenRoutes||{}),...Object.keys(s.fixedPrefixes||{})].filter(id=>id.startsWith(d.id+'-'));
  return Math.max(1,...ids.map(id=>Number(id.match(/-V(\d+)-R/)?.[1]||0)));
}
function recommendFleet(raw,rt,collab,old,control){
  const s=normalise(clone(raw)),limit=Math.min(MAX_VEHICLES,s.config.maxFleet),n=s.tasks.length;
  for(const d of s.depots)d.vehicles=requiredVehicles(s,d);
  const total=()=>s.depots.reduce((a,d)=>a+d.vehicles,0);
  if(total()>limit)throw Error('The recommended fleet limit must allow one vehicle per warehouse and all locked or protected vehicles.');
  let ctx=context(s,rt,collab),loads=new Map(s.depots.map(d=>[d.id,{n:0,service:0,load:0,volume:0}]));
  for(const t of s.tasks){let best=null;for(const d of s.depots)for(let day=1;day<=s.config.days;day++){const m=standalone(ctx,t,d,day);if(m&&(!best||m.metres<best.m.metres))best={d,m};if(m)break;}if(best){const x=loads.get(best.d.id);x.n++;x.service+=t.service;x.load+=t.demand;x.volume+=t.volume;}}
  const c=s.config,dayWork=Math.max(1,Math.min(c.maxWork,1440-c.departure)-c.loadingMinutes),slots=Math.max(1,c.days*c.roundsPerVehicle),need=new Map([...loads].map(([id,x])=>[id,Math.max(1,Math.ceil(x.n/(slots*c.maxStops)),Math.ceil(x.service/(c.days*dayWork)),Math.ceil(x.load/(slots*c.capacity)),c.volumeCapacity!==null?Math.ceil(x.volume/(slots*c.volumeCapacity)):0)]));
  while(total()<limit){const d=s.depots.slice().sort((a,b)=>(need.get(b.id)-b.vehicles)-(need.get(a.id)-a.vehicles))[0];if(!d||need.get(d.id)<=d.vehicles)break;d.vehicles++;}
  let best=null,attempts=0;const maxAttempts=limit+1;
  while(attempts++<maxAttempts){
    ctx=context(s,rt,collab);ctx.control=control;progress(ctx,'Checking fleet capacity',.05);
    const warm=validOld(ctx,best?.plan||old),p=bestOf(ctx,[fastConstruct(ctx,warm,'far'),fastConstruct(ctx,null,'near')]);best=p;
    if(p.evaluation.complete||total()>=limit)break;
    const scores=new Map(s.depots.map(d=>[d.id,0]));for(const t of p.evaluation.backlog){const ds=[];
      for(const d of s.depots){let cost=Infinity;for(let day=1;day<=c.days;day++){if(p.evaluation.days[day-1].stops>=c.maxDayStops)continue;const m=standalone(ctx,t,d,day);if(m)cost=Math.min(cost,m.metres);}if(Number.isFinite(cost))ds.push({d,cost});}
      ds.sort((a,b)=>a.cost-b.cost||a.d.id.localeCompare(b.d.id));if(ds.length){const a=ds[0];scores.set(a.d.id,scores.get(a.d.id)+1+(t.priority==='urgent'?n:0));}
    }
    const target=s.depots.slice().sort((a,b)=>scores.get(b.id)-scores.get(a.id)||a.vehicles-b.vehicles||a.id.localeCompare(b.id))[0];if(!target||scores.get(target.id)<=0)break;target.vehicles++;
  }
  ctx=context(s,rt,collab);ctx.control=control;let result=optimise(ctx,best?.plan);
  const used={};for(const r of result.evaluation.routes)if(r.ids.length)used[r.v.depot]=Math.max(used[r.v.depot]||0,r.v.vehicleIndex);
  for(const d of s.depots)d.vehicles=Math.max(1,used[d.id]||0,requiredVehicles(s,d));
  ctx=context(s,rt,collab);const plan=empty(ctx);for(const v of ctx.vehicles)plan[v.id]=result.plan[v.id]||[];
  return {...result,plan,evaluation:evaluate(ctx,plan),depots:s.depots,fleetRecommendation:{attempts:Math.min(attempts,maxAttempts),limit,used:s.depots.map(d=>({id:d.id,name:d.name,vehicles:used[d.id]||0,slots:d.vehicles})),available:total(),certifiedMinimum:false}};
}
function diagnostics(ctx,evaluation,plan){
  return evaluation.backlog.map(t=>{
    const reasons=[];
    if(t.demand>ctx.s.config.capacity+EPS)reasons.push('Demand exceeds one vehicle’s capacity.');
    if(ctx.s.config.volumeCapacity!==null&&t.volume>ctx.s.config.volumeCapacity+EPS)reasons.push('Volume exceeds one vehicle’s capacity.');
    if(t.service>ctx.s.config.maxRound+EPS)reasons.push('Service time exceeds the round-duration limit.');
    const suppliers=[...ctx.depots.values()].filter(d=>(t.home==='ANY'||t.home===d.id||(ctx.collab&&t.share))&&(!t.eligibleDepots||t.eligibleDepots.includes(d.id)));
    if(suppliers.length&&!suppliers.some(d=>Number.isFinite(ctx.rt.dist(d.node,t.node))&&Number.isFinite(ctx.rt.dist(t.node,d.node))))reasons.push('No reachable outbound and return journey from an eligible warehouse.');
    if(!reasons.length)reasons.push('The heuristic did not find a placement within the remaining fleet, inventory, scheduling and assignment limits. This is not a proof of infeasibility.');
    const cut=plan&&evaluation.feasible?repairCapacityCertificate(ctx,plan,[t.id]):null;
    const capacityCut=cut?{minimumAffectedRoutes:cut.minimumAffectedRoutes,scopeRoutes:cut.scopeRoutes,aggregateSufficient:cut.aggregateSufficient,scope:cut.scope}:null;
    return {id:t.id,label:t.label||String(t.id),reasons,capacityCut};
  });
}
function planScenario(raw,rt,collab,old,hooks={}){
  const check=validateScenario(raw);if(!check.valid)throw Error(check.errors.join(' '));
  const s=normalise(raw),level=LEVELS[s.config.optimisationLevel],started=now(),control={started,deadline:started+(s.config.timeLimitMs||level.seconds*1000),progress:hooks.progress,capacityRepair:hooks.capacityRepair!==false};
  let result;
  if(s.config.fleetMode==='recommend')result=recommendFleet(s,rt,collab,old,control);
  else{const ctx=context(s,rt,collab);ctx.control=control;result={...optimise(ctx,old),depots:clone(s.depots)};}
  const finalCtx=context({...s,depots:result.depots},rt,collab);result.evaluation=evaluate(finalCtx,result.plan);result.diagnostics=diagnostics(finalCtx,result.evaluation,result.plan);
  result.search.elapsedMs=now()-started;result.search.budgetReached=now()>control.deadline;
  result.assumptions={roadCosts:'directed',timeWindows:'service must finish by latest time',inventory:'total demand over this planning horizon',breaks:'only at warehouses and delivery stops; service/loading do not reset driving',guarantee:'feasible incumbent; no global optimality or minimum-fleet certificate'};
  if(hooks.progress)hooks.progress({phase:'Complete',fraction:1});return result;
}
function move(ctx,plan,id,target){
  const t=ctx.tasks.get(id),v=ctx.byVehicle.get(target);if(!t||!v)return {ok:false,reason:'Select a delivery and a round.'};
  if(ctx.protectedTasks.has(id)||frozen(ctx,target))return {ok:false,reason:'Unfreeze the route or its protected prefix before moving this delivery.'};
  if(!eligible(ctx,t,v))return {ok:false,reason:'This delivery is locked, required on another day or cannot be supplied by that warehouse.'};
  const p=clone(plan);for(const k of Object.keys(p))p[k]=p[k].filter(x=>x!==id);const found=insertions(ctx,p,t,target)[0];
  if(!found)return {ok:false,reason:'No insertion fits the round, daily, inventory or road-access limits.'};
  p[target]=found.trial;const e=evaluate(ctx,p);return e.feasible?{ok:true,plan:p}:{ok:false,reason:e.problems.join('; ')};
}
function reorder(ctx,plan,id,delta){
  const p=clone(plan),v=ctx.vehicles.find(v=>(p[v.id]||[]).includes(id));if(!v)return {ok:false,reason:'Delivery is not assigned.'};
  const r=p[v.id],i=r.indexOf(id),j=i+delta;if(j<0||j>=r.length)return {ok:false,reason:'Already at the end of the sequence.'};
  if(frozen(ctx,v.id)||i<prefixLength(ctx,v.id)||j<prefixLength(ctx,v.id))return {ok:false,reason:'Unfreeze the route or its protected prefix before changing this sequence.'};
  [r[i],r[j]]=[r[j],r[i]];const e=evaluate(ctx,p);return e.feasible?{ok:true,plan:p}:{ok:false,reason:e.problems.join('; ')};
}
// Conservative road parser: OSM driving roads, explicit one-ways, no turn restrictions.
function fromOSM(elements,name){if(!Array.isArray(elements)||elements.length>100000)throw Error('Road file too large or invalid. Export a small neighbourhood.');const all=new Map(elements.filter(x=>x.type==='node'&&Number.isFinite(x.lat)&&Number.isFinite(x.lon)).map(x=>[x.id,x])),nodes=[],edges=[],index=new Map(),types=new Set(['motorway','motorway_link','trunk','trunk_link','primary','primary_link','secondary','secondary_link','tertiary','tertiary_link','unclassified','residential','living_street','service']);
 function idx(osm,tag){if(index.has(osm))return index.get(osm);const n=all.get(osm);if(!n)return -1;const i=nodes.length;index.set(osm,i);nodes.push({id:i,lat:n.lat,lon:n.lon,label:tag.name||tag.highway});return i;}
 for(const w of elements){if(w.type!=='way'||!Array.isArray(w.nodes)||!w.tags||!types.has(w.tags.highway))continue;const t=w.tags;if([t.access,t.vehicle,t.motor_vehicle,t.motorcar].some(v=>['no','private','customers','delivery','destination','permit','agricultural','forestry'].includes(v))||Object.keys(t).some(k=>k.includes(':conditional'))||['reversible','alternating'].includes(t.oneway))continue;const reverse=t.oneway==='-1',one=reverse||['yes','1','true'].includes(t.oneway)||(t.oneway!=='no'&&(t.junction==='roundabout'||t.highway==='motorway'));for(let i=1;i<w.nodes.length;i++){if(!all.has(w.nodes[i-1])||!all.has(w.nodes[i]))continue;const a=idx(w.nodes[i-1],t),b=idx(w.nodes[i],t);if(a===b)continue;const d=Math.max(1,Math.round(distance(nodes[a],nodes[b])));if(reverse)edges.push([b,a,d]);else{edges.push([a,b,d]);if(!one)edges.push([b,a,d]);}if(nodes.length>MAX_NODES||edges.length>MAX_EDGES)throw Error('Road area exceeds the browser limit. Choose a smaller area.');}}
 return validateGraph({name,nodes,edges,directed:true});}
return {MAX_TASKS,MAX_DEPOTS,MAX_VEHICLES,clone,distance,validateGraph,nearest,router,fleet,context,eligible,metrics,empty,evaluate,availableRounds,groupSchedule,insertions,optimise,optimiseLarge,improvePlan,recommendFleet,planScenario,refineRoute,move,reorder,fromOSM,validateScenario,validatePlan,exactRouteOrder,reversalData,compare,repairBacklog,repairCapacityCertificate};
});
