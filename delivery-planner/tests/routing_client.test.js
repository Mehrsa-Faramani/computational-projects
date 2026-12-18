'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const O=require('../src/online-router.js');
const nodes=n=>Array.from({length:n},(_,i)=>({id:i,lat:52,lon:4+i/10000,label:`Delivery ${i}`}));
function fixture(options={}){
  const calls=[];
  const fetcher=async(url,{signal}={})=>{
    calls.push(url);
    if(options.fail?.())return {ok:false,status:400,json:async()=>({code:'NoSegment',message:'Could not find a matching segment for coordinate 1'})};
    const u=new URL(url),p=u.pathname.split('/').pop().split(';').map(x=>x.split(',').map(Number)),ss=u.searchParams.get('sources')?.split(';').map(Number)||p.map((_,i)=>i),dd=u.searchParams.get('destinations')?.split(';').map(Number)||p.map((_,i)=>i);
    assert.ok(p.length>=2&&p.length<=128);assert.ok(ss.length<=64&&dd.length<=64);
    const value=(i,j)=>{if(p[i][0]===p[j][0])return 0;const a=Math.round((p[i][0]-4)*10000),b=Math.round((p[j][0]-4)*10000);return a===2&&b===70?null:100000+a*1000+b;};
    const wp=i=>({distance:0,location:p[i]});
    return {ok:true,status:200,headers:{get:k=>k==='X-Autori-Data-Version'?(options.version?.()||'fixture-v1'):null},json:async()=>({code:'Ok',sources:ss.map(wp),destinations:dd.map(wp),distances:ss.map(i=>dd.map(j=>value(i,j))),durations:ss.map(i=>dd.map(j=>value(i,j)===null?null:value(i,j)/5))})};
  };
  return {calls,fetcher};
}
function client(f,other={}){return O.client({endpoint:'https://test.invalid/routing',dedicated:true,fetcher:f.fetcher,minInterval:0,retries:0,...other});}
for(const n of [65,129,193])test(`${n} locations never produce the invalid singleton request`,async()=>{
  const f=fixture(),c=client(f),progress=[];const m=await c.table(nodes(n),(a,b)=>progress.push([a,b]));
  const expected=Math.ceil(n/64)**2-1;assert.equal(f.calls.length,expected);assert.deepEqual(progress.at(-1),[expected,expected]);
  assert.equal(m.dist(n-1,n-1),0);assert.notEqual(m.dist(0,1),m.dist(1,0));
  if(n>70)assert.equal(m.dist(2,70),Infinity);
  assert.equal(c.stats().networkCells+c.stats().reusedCells+c.stats().selfCells,n*n);
});
test('add/remove/move/reorder reuse only unchanged directed road pairs',async()=>{
  const f=fixture(),c=client(f),original=nodes(64);await c.table(original);
  f.calls.length=0;let m=await c.table(nodes(65));assert.equal(f.calls.length,2);assert.equal(c.stats().reusedCells,64*64);assert.equal(c.stats().networkCells,128);assert.equal(m.dist(64,1),164001);
  f.calls.length=0;m=await c.table(nodes(60).reverse());assert.equal(f.calls.length,0);assert.equal(c.stats().reusedCells,3600);assert.equal(m.dist(1,2),101002);
  const moved=nodes(60);moved[1].lon=4.02;f.calls.length=0;m=await c.table(moved);assert.equal(c.stats().reusedCells,59*59);assert.equal(m.dist(1,2),300002);assert.equal(m.dist(2,1),102200);assert.ok(f.calls.length>0);
  m.d.fill(-1);m.snapped[0].lat=-85;const again=await c.table(moved);assert.equal(again.dist(2,1),102200);assert.equal(again.snapped[0].lat,52);
  c.clearCache();await c.table(moved);assert.equal(c.stats().reusedCells,0);
});
test('a failed incremental table never replaces the last completed cache',async()=>{
  let fail=false;const f=fixture({fail:()=>fail}),c=client(f);await c.table(nodes(3));fail=true;
  await assert.rejects(()=>c.table(nodes(4)),/Delivery.*matching|matching.*Delivery|Problem location/);
  f.calls.length=0;await c.table(nodes(3));assert.equal(f.calls.length,0);
});
test('dataset version change invalidates partial calculations and all cached costs',async()=>{
  let version='v1';const f=fixture({version:()=>version}),c=client(f);await c.table(nodes(3));version='v2';
  await assert.rejects(()=>c.table(nodes(4)),/dataset changed/);await c.table(nodes(4));assert.equal(c.stats().reusedCells,0);
});
test('expired snapshots are not reused',async()=>{
  const f=fixture(),c=client(f,{cacheTtlMs:0});await c.table(nodes(3));await c.table(nodes(3));assert.equal(c.stats().reusedCells,0);assert.equal(f.calls.length,2);
});
test('cancellation is distinct from a network timeout and keeps cache valid',async()=>{
  const controller=new AbortController();controller.abort();const f=fixture(),c=client(f);
  await assert.rejects(()=>c.table(nodes(3),()=>{},{signal:controller.signal}),{name:'AbortError'});assert.equal(f.calls.length,0);
  const slow=({timeout})=>O.client({dedicated:true,endpoint:'https://test.invalid/routing',minInterval:0,timeout,retries:0,fetcher:(_url,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>{const e=Error('aborted');e.name='AbortError';reject(e);},{once:true}))});
  const abort=new AbortController();const pending=slow({timeout:1000}).table(nodes(3),()=>{},{signal:abort.signal});setTimeout(()=>abort.abort(),10);
  await assert.rejects(pending,{name:'AbortError'});await assert.rejects(()=>slow({timeout:5}).table(nodes(3)),{name:'TimeoutError'});
});
test('unreachable cells, mismatched reachability, estimates and malformed geometry are distinguished',()=>{
  const w={distance:0,location:[4,52]},base={code:'Ok',sources:[w,w],destinations:[w,w],distances:[[0,null],[10,0]],durations:[[0,null],[2,0]]};
  assert.equal(O.validateMatrix(base,nodes(2)).dist(0,1),Infinity);
  assert.throws(()=>O.validateMatrix({...base,fallback_speed_cells:[[0,1]]},nodes(2)),/estimated/);
  assert.throws(()=>O.validateMatrix({...base,durations:[[0,1],[2,0]]},nodes(2)),/reachability/);
  assert.throws(()=>O.validateGeometry({code:'Ok',routes:[{distance:2,duration:1,geometry:{coordinates:[[999,52],[4,52]]}}]}));
});
test('HTTP body diagnostics name the failing point and never blindly retry HTTP 400',async()=>{
  const f=fixture({fail:()=>true}),c=client(f);await assert.rejects(()=>c.table(nodes(3)),/HTTP 400.*NoSegment.*Delivery 1/);assert.equal(f.calls.length,1);
});
test('CSV accepts quoted names, decimal loads and validates the whole import',()=>{
  const [r]=O.parseDeliveries('lat,lon,label,demand,volume,deadlineDay\n52,4,"Shop, north",2.5,0.6,2',{max:10,depots:['W1'],days:2});
  assert.equal(r.label,'Shop, north');assert.equal(r.demand,2.5);assert.equal(r.volume,.6);assert.equal(r.deadlineDay,2);
  assert.throws(()=>O.parseDeliveries('lat,lon,label\n52,4,"unclosed',{max:10,depots:['W1']}),/Unclosed/);
});
function saved(){return {scenario:{depots:[{id:'W1',name:'Depot',node:0,vehicles:1,open:420,close:1080,inventory:10}],tasks:[{id:1,node:1,label:'Task',home:'W1',service:5,demand:1,volume:2,deadlineDay:1}],config:{days:1,optimisationLevel:'thorough',volumeCapacity:5,loadingMinutes:15,breakAfterDrive:120,breakMinutes:15,travelTimeFactor:1.5,anySupplierConfirmed:true},plan:{'W1-D1-V1-R1':[1]},frozenRoutes:{'W1-D1-V1-R1':[1]},fixedPrefixes:{'W1-D1-V1-R1':[1]}},warehouses:[{id:'W1',lat:52,lon:4}],locations:[{id:1,lat:52.01,lon:4.01}]};}
test('scenario restore preserves requirements and fixed human decisions',()=>{
  const r=O.parseSavedScenario(saved()).scenario;assert.equal(r.tasks[0].volume,2);assert.equal(r.depots[0].inventory,10);assert.equal(r.config.travelTimeFactor,1.5);assert.equal(r.config.optimisationLevel,'thorough');assert.deepEqual(r.frozenRoutes,{'W1-D1-V1-R1':[1]});assert.deepEqual(r.fixedPrefixes,{'W1-D1-V1-R1':[1]});
  const bad=saved();bad.scenario.fixedPrefixes['W1-D1-V1-R1']=[999];assert.throws(()=>O.parseSavedScenario(bad),/fixed prefixes/);
});
