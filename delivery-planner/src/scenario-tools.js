/* Autori v0.11: pure scenario review helpers. No network requests or mutations. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AutoriScenario = api;
})(typeof globalThis === 'undefined' ? this : globalThis, function () {
  'use strict';
  function protectedRoute(state, taskId) {
    for (const [route, ids] of Object.entries(state.frozenRoutes || {}))
      if (ids.includes(taskId)) return { route, kind: 'frozen route' };
    for (const [route, ids] of Object.entries(state.fixedPrefixes || {}))
      if (ids.includes(taskId)) return { route, kind: 'protected beginning of a route' };
    return null;
  }
  function review(state) {
    const c = state.config, errors = [], warnings = [];
    if (!state.depots.length) errors.push('Add at least one warehouse.');
    if (!state.tasks.length) errors.push('Add at least one delivery point.');
    const flexible = state.tasks.filter(t => t.home === 'ANY').length;
    if (state.depots.length > 1 && flexible && !c.anySupplierConfirmed)
      errors.push('Confirm that every selected warehouse can supply the flexible deliveries, or choose their actual suppliers.');
    if (c.fleetMode === 'recommend' && c.maxFleet < state.depots.length)
      errors.push('The fleet cap must allow at least one vehicle slot per warehouse.');
    const dayLower = Math.ceil(state.tasks.length / c.maxDayStops);
    if (dayLower > c.days) warnings.push(`The daily stop limit requires at least ${dayLower} days. A ${c.days}-day plan will leave deliveries unassigned.`);
    const excessive = state.tasks.filter(t => t.demand > c.capacity || (c.volumeCapacity != null && (t.volume || 0) > c.volumeCapacity));
    if (excessive.length) warnings.push(`${excessive.length} delivery load(s) exceed a vehicle's capacity. These cannot fit without changing the load or capacity.`);
    const windows = state.tasks.filter(t => t.earliest != null && t.latest != null && t.latest - t.earliest < t.service);
    if (windows.length) warnings.push(`${windows.length} delivery window(s) are shorter than the required service time.`);
    if (c.breakAfterDrive > 0 && !(c.breakMinutes > 0)) errors.push('Set a positive break duration when using a driving-break interval.');
    const frozen = Object.keys(state.frozenRoutes || {}).length;
    const prefixes = Object.keys(state.fixedPrefixes || {}).length;
    if (frozen || prefixes) warnings.push(`${frozen} route(s) frozen; ${prefixes} route beginning(s) protected. These choices constrain reoptimisation.`);
    return { errors, warnings, flexible, frozen, prefixes, dayLower };
  }
  function comparePlans(before, after) {
    return {
      deliveries: after.assigned - before.assigned,
      metres: after.metres - before.metres,
      work: after.work - before.work,
      vehicles: after.vehiclesUsed - before.vehiclesUsed,
      rounds: after.rounds - before.rounds,
      feasible: after.feasible,
      complete: after.complete,
    };
  }
  // Compare decisions, not only total kilometres. Task IDs keep their types.
  // Insertions/deletions do not count as a reordering of the retained tasks.
  function planChanges(before, after) {
    function locate(plan) {
      const positions = new Map();
      for (const [route, ids] of Object.entries(plan || {})) {
        if (!Array.isArray(ids)) throw Error('A route must contain an ordered task list.');
        for (const id of ids) {
          if (positions.has(id)) throw Error('A delivery appears in more than one route.');
          positions.set(id, route);
        }
      }
      return positions;
    }
    const old = locate(before), next = locate(after), moved = [], added = [], removed = [], reorderedRoutes = [];
    for (const [id, route] of old) {
      if (!next.has(id)) removed.push(id);
      else if (next.get(id) !== route) moved.push({id, from: route, to: next.get(id)});
    }
    for (const id of next.keys()) if (!old.has(id)) added.push(id);
    const changedRoutes = [];
    for (const route of new Set([...Object.keys(before || {}), ...Object.keys(after || {})])) {
      const a = before?.[route] || [], b = after?.[route] || [];
      if (a.length !== b.length || a.some((id, i) => id !== b[i])) changedRoutes.push(route);
      const common = new Set(a.filter(id => next.get(id) === route));
      const keptA = a.filter(id => common.has(id)), keptB = b.filter(id => common.has(id));
      if (keptA.some((id, i) => id !== keptB[i])) reorderedRoutes.push(route);
    }
    return {moved, added, removed, reorderedRoutes, changedRoutes};
  }
  function cityMatches(cities, query, limit = 8) {
    const fold = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const q = fold(query).trim();
    if (q.length < 2) return [];
    const tokens = q.split(/\s+/);
    const rank = a => fold(a[0]) === q || fold(a[1]) === q ? 0 : (fold(a[0]).startsWith(q) || fold(a[1]).startsWith(q) ? 1 : 2);
    return cities.filter(a => tokens.every(t => fold(`${a[0]} ${a[1]} ${a[2]}`).includes(t)))
      .sort((a, b) => rank(a) - rank(b) || b[5] - a[5] || a[0].localeCompare(b[0]))
      .slice(0, limit);
  }
  return { protectedRoute, review, comparePlans, planChanges, cityMatches };
});
