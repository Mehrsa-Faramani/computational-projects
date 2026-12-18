'use strict';
const engine = require('../src/planner-engine.js');
const {generate, validate} = require('../benchmarks/run_synthetic.js');

const input = generate('clustered', 12, 7101);
const scenario = structuredClone(input.scenario);
scenario.config.timeLimitMs = 200;
const road = {
  dist: (from, to) => input.distance[from][to],
  minutes: (from, to) => input.minutes[from][to]
};
const result = engine.planScenario(scenario, road, false, null);
const check = validate(input, result);
if (!check.validPartial ||
    check.assigned !== result.evaluation.assigned ||
    Math.abs(check.distance - result.evaluation.metres) > 1e-6 ||
    check.complete !== result.evaluation.complete) {
  throw Error('Independent validation mismatch');
}
console.log(JSON.stringify({
  example: input.name,
  assigned: check.assigned,
  required: scenario.tasks.length,
  complete: check.complete,
  distanceMetres: check.distance,
  vehicles: result.evaluation.vehiclesUsed,
  rounds: result.evaluation.rounds,
  plan: Object.fromEntries(Object.entries(result.plan).filter(([, stops]) => stops.length)),
  unscheduled: check.missing
}, null, 2));
