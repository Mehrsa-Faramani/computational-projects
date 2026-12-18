#!/usr/bin/env node
'use strict';
/* Reproducible, synthetic smoke study of the unchanged operational engine.
   No map requests, user data or external solver-performance claims. */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const E = require('../src/planner-engine.js');
const ROOT = path.resolve(__dirname, '..');
const hash = value => crypto.createHash('sha256').update(value).digest('hex');

function randomSource(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function generate(family, count, seed) {
  const random = randomSource(seed);
  const points = [[0, 0], [100, 100]];
  for (let i = 0; i < count; i++) {
    const x = random(), y = random();
    if (family === 'corridor') points.push([100 * x, 8 * y + 45]);
    else if (family === 'clustered') points.push([(i % 2) * 70 + 15 * x, (i % 2) * 70 + 15 * y]);
    else points.push([Math.floor(x * 10) * 10, Math.floor(y * 10) * 10]);
  }
  // Deliberately directed synthetic costs; not an actual road-network closure.
  const distance = points.map((a, i) => points.map((b, j) => i === j ? 0 :
    Math.round(100 + Math.hypot(a[0] - b[0], a[1] - b[1]) * 50 + ((i * 19 + j * 43) % 97))));
  const minutes = distance.map(row => row.map(value => value / 500));
  const scenario = {
    depots: [{id:'W1',name:'Synthetic west',node:0,vehicles:2}, {id:'W2',name:'Synthetic east',node:1,vehicles:2}],
    tasks: Array.from({length: count}, (_, i) => ({id:i+1,node:i+2,label:`Example ${i+1}`,home:'ANY',service:3,demand:1+(i%3),volume:0,priority:'normal',day:0})),
    config: {days:2,roundsPerVehicle:2,maxStops:12,maxDayStops:1000,maxRound:240,maxDrive:180,maxWork:600,departure:480,reload:5,capacity:24,speed:30,objective:'distance',fleetMode:'fixed',maxFleet:12,optimisationLevel:'balanced',anySupplierConfirmed:true}
  };
  return {name:`${family}-${count}-${seed}`,family,count,seed,points,distance,minutes,scenario};
}

function validate(input, result) {
  // Independent reconstruction: never use the engine's own feasibility flag.
  const config = input.scenario.config;
  const tasks = new Map(input.scenario.tasks.map(t => [t.id,t]));
  const depots = new Map(result.depots.map(d => [d.id,d]));
  const seen = new Set(), clocks = new Map(), dayCount = new Map();
  const errors = [];
  let distance = 0;
  const entries = Object.entries(result.plan).sort(([a],[b]) => a.localeCompare(b, undefined, {numeric:true}));
  for (const [route, ids] of entries) {
    if (!ids.length) continue;
    const match = route.match(/^(.*)-D(\d+)-V(\d+)-R(\d+)$/);
    if (!match) { errors.push('Unknown round key'); continue; }
    const [,home,dayText,vehicleText,roundText] = match;
    const day = +dayText, depot = depots.get(home), key = `${home}-${day}-${vehicleText}`;
    if (!depot || day < 1 || day > config.days || +vehicleText < 1 || +vehicleText > depot.vehicles || +roundText < 1 || +roundText > config.roundsPerVehicle) {
      errors.push('Invalid warehouse/day/vehicle/round'); continue;
    }
    const start = (clocks.get(key) ?? config.departure) + (clocks.has(key) ? config.reload : 0);
    let node = depot.node, clock = start, drive = 0, load = 0;
    for (const id of ids) {
      const task = tasks.get(id);
      if (!task || seen.has(id)) { errors.push('Unknown or repeated delivery'); continue; }
      seen.add(id);
      const d = input.distance[node][task.node], dt = input.minutes[node][task.node];
      distance += d; drive += dt; clock += dt + task.service; load += task.demand; node = task.node;
    }
    distance += input.distance[node][depot.node];
    drive += input.minutes[node][depot.node]; clock += input.minutes[node][depot.node];
    if (ids.length > config.maxStops || load > config.capacity || drive > config.maxDrive + 1e-6 || clock-start > config.maxRound + 1e-6 || clock > config.departure+config.maxWork+1e-6) errors.push('Operational limit exceeded');
    clocks.set(key,clock); dayCount.set(day,(dayCount.get(day)||0)+ids.length);
  }
  if ([...dayCount.values()].some(n => n > config.maxDayStops)) errors.push('Daily stop limit exceeded');
  const missing = [...tasks.keys()].filter(id => !seen.has(id));
  return {validPartial:errors.length===0,complete:errors.length===0&&missing.length===0,assigned:seen.size,distance,missing,errors};
}

function main() {
  const args = process.argv.slice(2);
  let output, budget = 200;
  for (let i=0;i<args.length;i++) {
    if (args[i] === '--output') output = args[++i];
    else if (args[i] === '--budget-ms') budget = Number(args[++i]);
    else throw Error(`Unknown option: ${args[i]}`);
  }
  if (!output) throw Error('Use --output with a new directory. Existing results are never overwritten.');
  if (!Number.isFinite(budget) || budget < 50 || budget > 10000) throw Error('Use a budget between 50 and 10000 ms.');
  output = path.resolve(output);
  if (fs.existsSync(output)) throw Error('Output already exists; choose a fresh directory.');
  const cases = ['clustered','corridor','grid'].flatMap(f => [12,36,72].flatMap(n => [7101,7102,7103].map(seed => generate(f,n,seed))));
  const serialised = JSON.stringify(cases);
  fs.mkdirSync(output,{recursive:true});
  fs.writeFileSync(path.join(output,'inputs.json'),serialised+'\n');
  const rows=[];
  for (const input of cases) {
    const scenario=structuredClone(input.scenario); scenario.config.timeLimitMs=budget;
    const road={dist:(a,b)=>input.distance[a][b],minutes:(a,b)=>input.minutes[a][b]};
    const start=performance.now();
    const result=E.planScenario(scenario,road,false,null);
    const elapsed=performance.now()-start;
    const check=validate(input,result);
    if (!check.validPartial || check.assigned!==result.evaluation.assigned || Math.abs(check.distance-result.evaluation.metres)>1e-6 || check.complete!==result.evaluation.complete) throw Error('Independent validation mismatch: '+input.name);
    const row={name:input.name,family:input.family,deliveries:input.count,seed:input.seed,allowanceMs:budget,elapsedMs:elapsed,overrunMs:Math.max(0,elapsed-budget),assigned:check.assigned,complete:check.complete,validPartial:check.validPartial,distance:check.distance,vehicles:result.evaluation.vehiclesUsed,rounds:result.evaluation.rounds};
    rows.push(row);
    fs.appendFileSync(path.join(output,'raw.jsonl'),JSON.stringify({input:input.name,metrics:row,plan:result.plan,validation:check})+'\n');
  }
  const fields=Object.keys(rows[0]);
  fs.writeFileSync(path.join(output,'results.csv'),fields.join(',')+'\n'+rows.map(row=>fields.map(k=>row[k]).join(',')).join('\n')+'\n');
  const summary={protocol:'synthetic-ui-stage-smoke-v1',instances:rows.length,complete:rows.filter(r=>r.complete).length,validPartial:rows.filter(r=>r.validPartial).length,node:process.version,platform:process.platform,architecture:process.arch,logicalCpus:os.cpus().length,engineSHA256:hash(fs.readFileSync(path.join(ROOT,'src/planner-engine.js'))),runnerSHA256:hash(fs.readFileSync(__filename)),inputsSHA256:hash(serialised),timing:'Serial cooperative wall-clock allowance. Times include engine context/model construction and solve. Input generation, process startup, matrix construction and validation are excluded; actual overrun is retained.',claims:'Synthetic smoke study only; no external solver, industrial superiority, optimality gap or statistical-significance claim.'};
  fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify(summary,null,2)+'\n');
  console.log(JSON.stringify({instances:summary.instances,complete:summary.complete,validPartial:summary.validPartial,output},null,2));
}

module.exports={generate,validate};
if (require.main===module) main();
