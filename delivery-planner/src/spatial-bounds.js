/* Autori v0.12: a floating-point illustration, not a certificate engine.
   Exact-rational checks and assumptions: research/v012_spectral_bounds.py. */
(function (root) {
  'use strict';
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  function moments(points) {
    if (!points.length) throw new Error('At least one point is required.');
    const n = points.length, mean = points.reduce((m,p) => ({x:m.x+p.x/n,y:m.y+p.y/n}), {x:0,y:0});
    let xx=0, xy=0, yy=0;
    for (const p of points) { const x=p.x-mean.x, y=p.y-mean.y; xx+=x*x/n; xy+=x*y/n; yy+=y*y/n; }
    const trace=xx+yy, det=Math.max(0,xx*yy-xy*xy), disc=Math.hypot(xx-yy,2*xy);
    return {mean,xx,xy,yy,trace,det,major:Math.sqrt(Math.max(0,(trace+disc)/2)),minor:Math.sqrt(Math.max(0,(trace-disc)/2)),angle:Math.atan2(2*xy,xx-yy)/2};
  }
  function hull(points) {
    const p=points.map(a=>({x:a.x,y:a.y})).sort((a,b)=>a.x-b.x||a.y-b.y).filter((a,i,s)=>!i||a.x!==s[i-1].x||a.y!==s[i-1].y);
    if(p.length<=1)return p;
    const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
    const lower=[],upper=[];
    for(const a of p){while(lower.length>=2&&cross(lower.at(-2),lower.at(-1),a)<=0)lower.pop();lower.push(a);}
    for(const a of p.slice().reverse()){while(upper.length>=2&&cross(upper.at(-2),upper.at(-1),a)<=0)upper.pop();upper.push(a);}
    return lower.slice(0,-1).concat(upper.slice(0,-1));
  }
  function perimeter(p){return p.length<2?0:p.reduce((s,a,i)=>s+distance(a,p[(i+1)%p.length]),0);}
  function exactTour(points) {
    const n=points.length;
    if(n<1||n>10)throw new Error('The small exact illustration supports 1–10 points.');
    if(n===1)return {cost:0,order:[0,0]};
    const size=1<<(n-1), dp=Array.from({length:size},()=>new Float64Array(n).fill(Infinity)),prev=Array.from({length:size},()=>new Int16Array(n).fill(-1));
    for(let j=1;j<n;j++)dp[1<<(j-1)][j]=distance(points[0],points[j]);
    for(let mask=1;mask<size;mask++)for(let j=1;j<n;j++)if(mask&(1<<(j-1))){
      const before=mask^(1<<(j-1));if(!before)continue;
      for(let k=1;k<n;k++)if(before&(1<<(k-1))){const value=dp[before][k]+distance(points[k],points[j]);if(value<dp[mask][j]){dp[mask][j]=value;prev[mask][j]=k;}}
    }
    let best=Infinity,end=-1;
    for(let j=1;j<n;j++){const v=dp[size-1][j]+distance(points[j],points[0]);if(v<best){best=v;end=j;}}
    const reversed=[];let mask=size-1;
    while(end!==-1){reversed.push(end);const next=prev[mask][end];mask^=1<<(end-1);end=next;}
    return {cost:best,order:[0,...reversed.reverse(),0]};
  }
  function analyse(points){
    const m=moments(points), boundary=hull(points), tour=exactTour(points);
    const traceBound=4*Math.sqrt(m.trace),detBound=2*Math.PI*Math.pow(m.det,.25);
    return {moments:m,hull:boundary,hullBound:perimeter(boundary),traceBound,detBound,covarianceBound:Math.max(traceBound,detBound),tour};
  }
  const api={distance,moments,hull,perimeter,exactTour,analyse};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  root.AutoriSpatialLab=api;
  if(typeof document==='undefined'||!document.getElementById('spatial-app'))return;
  const $=id=>document.getElementById(id), ns='http://www.w3.org/2000/svg';
  const examples={
    compact:[{x:22,y:26},{x:65,y:20},{x:80,y:60},{x:50,y:83},{x:19,y:65},{x:40,y:40},{x:61,y:58},{x:42,y:62}],
    corridor:[{x:10,y:48},{x:21,y:50},{x:32,y:47},{x:44,y:53},{x:55,y:49},{x:67,y:52},{x:79,y:48},{x:91,y:51}],
    clusters:[{x:14,y:20},{x:25,y:18},{x:19,y:30},{x:30,y:31},{x:72,y:71},{x:86,y:65},{x:76,y:85},{x:89,y:82}],
    line:[{x:15,y:50},{x:25,y:50},{x:35,y:50},{x:45,y:50},{x:55,y:50},{x:65,y:50},{x:75,y:50},{x:85,y:50}]
  };
  let points=examples.compact.map(p=>({...p})), selected=0, dragging=null;
  function svg(tag,attrs){const el=document.createElementNS(ns,tag);for(const[k,v]of Object.entries(attrs))el.setAttribute(k,String(v));return el;}
  const xy=p=>`${p.x*6},${600-p.y*6}`;
  const fmt=x=>x.toFixed(2);
  function render(){
    const a=analyse(points),m=a.moments,plane=$('spatial-plane');plane.replaceChildren();
    for(let k=0;k<=100;k+=10){plane.append(svg('line',{x1:k*6,y1:0,x2:k*6,y2:600,stroke:'#e1e9e5'}),svg('line',{x1:0,y1:k*6,x2:600,y2:k*6,stroke:'#e1e9e5'}));}
    plane.append(svg('polygon',{points:a.hull.map(xy).join(' '),fill:'#dceee4','fill-opacity':'.7',stroke:'#9cafaa','stroke-width':2,'stroke-dasharray':'7 5'}));
    plane.append(svg('ellipse',{cx:m.mean.x*6,cy:600-m.mean.y*6,rx:m.major*6,ry:m.minor*6,transform:`rotate(${-m.angle*180/Math.PI} ${m.mean.x*6} ${600-m.mean.y*6})`,fill:'#baa8e8','fill-opacity':'.35',stroke:'#7860ab','stroke-width':2}));
    plane.append(svg('polyline',{points:a.tour.order.map(i=>xy(points[i])).join(' '),fill:'none',stroke:'#176c54','stroke-width':3}));
    points.forEach((p,i)=>{const group=svg('g',{'data-point':i,'aria-hidden':true,style:'cursor:grab'});group.append(svg('circle',{cx:p.x*6,cy:600-p.y*6,r:i===selected?12:10,fill:i===0?'#b46b23':'#176c54',stroke:'#fff','stroke-width':3}));const label=svg('text',{x:p.x*6+14,y:600-p.y*6-12,fill:'#24392f','font-size':15,'font-weight':700});label.textContent=i===0?'Depot':String(i);group.append(label);plane.append(group);});
    $('bound-trace').textContent=fmt(a.traceBound);$('bound-det').textContent=fmt(a.detBound);$('bound-hull').textContent=fmt(a.hullBound);$('bound-optimum').textContent=fmt(a.tour.cost);
    $('moment-trace').textContent=fmt(m.trace);$('moment-det').textContent=fmt(m.det);
    $('bound-coverage').textContent=a.tour.cost?`${(100*a.covarianceBound/a.tour.cost).toFixed(1)}% of this small tour's optimal length`:'All points coincide: every length is zero.';
    $('spatial-x').value=points[selected].x;$('spatial-y').value=points[selected].y;$('spatial-point').value=selected;
    $('spatial-status').textContent=m.det<1e-8?'These points are collinear: the determinant bound is zero, while the trace bound still captures their length.':'The covariance bounds are valid here, but the hull bound is at least as strong. A bound estimates a minimum; it does not construct the route.';
  }
  function changeAxis(axis,input){const n=Number(input.value);if(!Number.isFinite(n))return;points[selected][axis]=Math.round(Math.max(0,Math.min(100,n)));render();}
  $('spatial-example').addEventListener('change',()=>{points=examples[$('spatial-example').value].map(p=>({...p}));selected=0;render();});
  $('spatial-point').addEventListener('change',()=>{selected=Number($('spatial-point').value);render();});
  $('spatial-x').addEventListener('input',e=>changeAxis('x',e.target));$('spatial-y').addEventListener('input',e=>changeAxis('y',e.target));
  $('spatial-plane').addEventListener('pointerdown',e=>{const target=e.target.closest('[data-point]');if(!target)return;selected=Number(target.dataset.point);dragging=e.pointerId;$('spatial-plane').setPointerCapture(e.pointerId);render();});
  $('spatial-plane').addEventListener('pointermove',e=>{if(dragging!==e.pointerId)return;const rect=$('spatial-plane').getBoundingClientRect();points[selected]={x:Math.round(Math.max(0,Math.min(100,(e.clientX-rect.left)/rect.width*100))),y:Math.round(Math.max(0,Math.min(100,100-(e.clientY-rect.top)/rect.height*100)))};render();});
  $('spatial-plane').addEventListener('pointerup',()=>{dragging=null;});$('spatial-plane').addEventListener('pointercancel',()=>{dragging=null;});
  render();
})(typeof globalThis!=='undefined'?globalThis:this);
