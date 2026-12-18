const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../src/scenario-tools.js');
test('three-round capacity repair reports two transfers and one newly scheduled delivery',()=>{
 const a={A:[1,2],B:[3,4],C:[5]},b={A:[2,6],B:[4,1],C:[5,3]},x=S.planChanges(a,b);
 assert.deepEqual(x.moved,[{id:1,from:'A',to:'B'},{id:3,from:'B',to:'C'}]);
 assert.deepEqual(x.added,[6]);assert.deepEqual(x.removed,[]);assert.deepEqual(x.reorderedRoutes,[]);
 assert.deepEqual(x.changedRoutes,['A','B','C']);assert.deepEqual(a,{A:[1,2],B:[3,4],C:[5]});
});
test('insertion shifts positions without falsely claiming relative-order changes',()=>{
 assert.deepEqual(S.planChanges({A:[1,2,3]},{A:[4,1,2,3]}).reorderedRoutes,[]);
 assert.deepEqual(S.planChanges({A:[1,2,3]},{A:[3,2,1]}).reorderedRoutes,['A']);
});
test('removed tasks and changed days are visible even when the totals match',()=>{
 const x=S.planChanges({'W-D1-V1-R1':[1,2]},{'W-D2-V1-R1':[2,3]});
 assert.deepEqual(x.removed,[1]);assert.deepEqual(x.added,[3]);assert.equal(x.moved.length,1);
});
test('invalid duplicate assignments are not converted into misleading change summaries',()=>{
 assert.throws(()=>S.planChanges({A:[1],B:[1]},{}),/more than one/);
 assert.throws(()=>S.planChanges({},{A:[1,1]}),/more than one/);
});
