const test=require('node:test');const assert=require('node:assert/strict');
const S=require('../src/spatial-bounds.js');
function brute(points){let best=Infinity;const visit=(order,left,cost)=>{if(!left.length){best=Math.min(best,cost+S.distance(points[order.at(-1)],points[0]));return;}for(const x of left)visit([...order,x],left.filter(y=>y!==x),cost+S.distance(points[order.at(-1)],points[x]));};visit([0],points.slice(1).map((_,i)=>i+1),0);return best;}
test('small-tour dynamic programme agrees with independent permutation enumeration',()=>{
  for(const p of [[{x:0,y:0},{x:1,y:0}], [{x:2,y:4},{x:7,y:1},{x:6,y:9},{x:4,y:3},{x:0,y:8}], [{x:0,y:0},{x:0,y:0},{x:3,y:4},{x:3,y:4}]] ){
    const a=S.analyse(p);assert.ok(Math.abs(a.tour.cost-brute(p))<1e-9);assert.equal(new Set(a.tour.order.slice(0,-1)).size,p.length);assert.equal(a.tour.order[0],a.tour.order.at(-1));assert.ok(a.covarianceBound<=a.hullBound+1e-9);assert.ok(a.hullBound<=a.tour.cost+1e-9);
  }
});
test('collinear determinant degeneracy and two-point trace equality remain visible',()=>{const p=[{x:2,y:1},{x:8,y:9}],a=S.analyse(p);assert.ok(a.detBound<1e-9);assert.equal(a.traceBound,20);assert.equal(a.tour.cost,20);assert.equal(a.hullBound,20);});
test('covariance length bounds are rotation invariant and scale as lengths',()=>{
  const p=[{x:0,y:0},{x:10,y:0},{x:4,y:5},{x:3,y:8}],a=S.analyse(p),b=S.analyse(p.map(t=>({x:3*(.6*t.x-.8*t.y)+100,y:3*(.8*t.x+.6*t.y)-70})));
  for(const k of ['traceBound','detBound','hullBound'])assert.ok(Math.abs(b[k]-3*a[k])<1e-8);assert.ok(Math.abs(b.tour.cost-3*a.tour.cost)<1e-8);
});
test('bounded deterministic point sets satisfy the stated comparison',()=>{let seed=20261210;const rand=()=>{seed=(1664525*seed+1013904223)>>>0;return seed%101;};for(let k=0;k<60;k++){const a=S.analyse(Array.from({length:8},()=>({x:rand(),y:rand()})));assert.ok(a.covarianceBound<=a.hullBound+1e-8);assert.ok(a.hullBound<=a.tour.cost+1e-8);}});
