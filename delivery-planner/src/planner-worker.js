/* v0.12: isolate optimisation from the map. Cancellation terminates this worker;
   the caller retains its previous scenario and feasible plan. */
importScripts('planner-engine.js?v=012','online-router.js?v=012');
self.onmessage=({data})=>{
  try {
    const matrix=data.graph?AutoriPlanner.router(AutoriPlanner.validateGraph(data.graph)):
      AutoriOnline.makeMatrix(data.ids,data.d,data.t);
    const result=AutoriPlanner.planScenario(data.s,matrix,!!data.collab,data.old,
      {progress:progress=>self.postMessage({progress})});
    self.postMessage({result});
  } catch(e) { self.postMessage({error:e.message||String(e)}); }
};
