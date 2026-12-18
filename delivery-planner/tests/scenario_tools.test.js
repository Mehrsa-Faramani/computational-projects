const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../src/scenario-tools.js');
const scenario = () => ({depots:[{id:'W1'},{id:'W2'}],tasks:[{id:1,home:'ANY',demand:1,service:10}],config:{days:1,maxDayStops:10,maxStops:5,capacity:10,fleetMode:'fixed',breakAfterDrive:0,breakMinutes:0}});

test('flexible suppliers require explicit multi-warehouse goods confirmation', () => {
  const s=scenario();assert.match(S.review(s).errors.join(' '),/Confirm/);
  s.config.anySupplierConfirmed=true;assert.equal(S.review(s).errors.length,0);
  s.config.anySupplierConfirmed=false;s.tasks[0].home='W1';assert.equal(S.review(s).errors.length,0);
});
test('partial-planning warnings do not claim mathematical infeasibility', () => {
  const s=scenario();s.config.anySupplierConfirmed=true;s.config.maxDayStops=1;
  s.tasks.push({id:2,home:'W1',demand:20,service:30,earliest:480,latest:490});
  const q=S.review(s);assert.equal(q.errors.length,0);assert.equal(q.warnings.length,3);assert.equal(q.dayLower,2);
});
test('frozen route membership and prefix protection are distinct', () => {
  const s=scenario();s.frozenRoutes={r1:[1,2]};s.fixedPrefixes={r2:[3]};
  assert.equal(S.protectedRoute(s,1).kind,'frozen route');
  assert.match(S.protectedRoute(s,3).kind,/beginning/);assert.equal(S.protectedRoute(s,4),null);
});
test('city search handles accents and country tokens without a geocoding API', () => {
  const rows=[['Helsinki','Helsinki','FI',60.1,24.9,600000],['Paris','Paris','FR',48,2,2000000],['París','Paris','US',30,-90,30000]];
  assert.equal(S.cityMatches(rows,'helsinki')[0][2],'FI');
  assert.equal(S.cityMatches(rows,'paris us')[0][2],'US');
  assert.equal(S.cityMatches(rows,'p').length,0);
});
test('a configured driving-break interval requires a positive break', () => {
  const s=scenario();s.config.anySupplierConfirmed=true;s.config.breakAfterDrive=240;
  assert.match(S.review(s).errors.join(' '),/positive break/);
});
