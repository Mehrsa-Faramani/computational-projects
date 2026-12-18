# Delivery Route Planner

The [field service project](../maintenance-scheduling/) showed how much distances can vary between days with the same number of visits. This planner uses directed travel times and distances to assign deliveries to warehouses, vehicles and rounds. It checks service time and capacity, lists unassigned stops and lets a dispatcher edit the plan in the [browser application](https://www.mehrsafaramani.com/delivery-planner.html).

## Run locally

Use Node.js 20 or later from this directory. The example and tests run offline with built-in modules.

```sh
node examples/run_example.js
node --test tests/*.test.js
node benchmarks/run_synthetic.js --output run-01 --budget-ms 200
```

The [example](examples/run_example.js) generates 12 requests and two warehouses. It checks the assignments and travel costs independently. The [example CSV](examples/synthetic-deliveries.csv) is a separate small input for the website. Each benchmark needs a fresh output directory.

## How the planner works

| Component | Purpose |
| --- | --- |
| [Scenario tools](src/scenario-tools.js) | Check inputs and distinguish reassigned stops from changes in visit order |
| [Road costs](src/online-router.js) | Request directed travel matrices, reuse costs and handle unreachable destinations |
| [Optimisation engine](src/planner-engine.js) | Construct routes, improve sequences and try to repair overloaded rounds |
| [Worker](src/planner-worker.js) | Run planning separately from the browser interface |
| [Spatial bounds](src/spatial-bounds.js) | Compare geometric estimates on small point sets |

The [benchmark](benchmarks/run_synthetic.js) covers three layouts, three sizes and three seeds. In this [recorded run](benchmarks/example-results.csv), all 27 synthetic cases passed the feasibility checks with all deliveries assigned. The time budget is approximate. Hardware and timing can change the solution. A feasible solution can still have a shorter alternative.

Read the [mathematics](docs/MATHEMATICS.md), [architecture](docs/ARCHITECTURE.md) and [project history](docs/PROVENANCE.md). The [tests](tests/) cover constraints, directed costs, multi-route repair, edits and geometry. Live routing infrastructure and prepared road data are separate. See [third-party notices](THIRD_PARTY_NOTICES.md) and [licensing status](LICENSING_STATUS.md).
