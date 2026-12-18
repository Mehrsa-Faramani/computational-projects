# Computational architecture

The browser-based user interface is maintained separately and is not included in this repository. This source package exposes the computational modules used by that application.

- `src/planner-engine.js` is the frozen v0.12 heuristic. It builds a scenario context, evaluates vehicle rounds and complete working days, and searches feasible groupings and orderings. `planScenario(scenario, road, collab, incumbent)` accepts directed distance and time functions (metres and minutes) and returns the plan, evaluation and depot records.
- `src/online-router.js` handles OSRM matrix requests, batching, unreachable arcs and directional cache reuse. It can supply travel-cost functions or use a synthetic matrix for tests. A travel-distance matrix from OSRM gives distances along profile-selected paths, not necessarily independently shortest-distance paths.
- `src/scenario-tools.js` contains pure scenario checking, protections and plan-difference utilities; it also contains generic catalogue-search logic but no catalogue or graphical interface.
- `src/spatial-bounds.js` implements small Euclidean-tour calculations and covariance comparisons. The separate Python research modules supply exact/conservative reference models; they are not silently invoked by the operational optimiser.
- `src/planner-worker.js` is an optional browser worker adapter, retained with its original bytes to verify provenance. It is not needed for the headless example.


The browser interface and local OSRM service are separate. The [test suite](../tests/) uses synthetic data and mocked routing responses. The [engine and worker checksums](frozen_engine.json) refer to the unmodified website modules. The synthetic benchmark entry point works without a browser or road server.
