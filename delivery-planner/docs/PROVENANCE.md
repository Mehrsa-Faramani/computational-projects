# Project history and contribution boundaries

## Original direction, 2022

Mehrsa Faramani began the original delivery and maintenance scheduling project in 2022. The supplied research direction uses covariance-determinant-based spatial dispersion and shared road-path similarity to investigate grouping and allocating tasks. The private original source and data remain a separate archive. This repository does not redistribute that archive or retroactively attribute every later implementation to 2022.

## Subsequent development

Later work developed a browser application, directed road-cost integration, multiple-warehouse scheduling, human route editing, feasibility checks, incremental road-cost reuse and a bounded multi-route repair stage. Mathematical investigations added exact moment updates, conservative geometry-based lower bounds, directed single-gate block reference models and experiments on structured repair problems. These later contributions are dated in their research records, rather than presented as original 2022 results.

The source-only repository preserves the v0.12 operational engine and worker byte-for-byte. The canonical hashes are in `frozen_engine.json`. Internal names containing `autori` remain where needed for compatibility with existing model names; the public project name is Delivery Route Planner.

## Established methods and dependencies

Covariance matrices, generalised variance/determinants, shortest-path methods, Tarjan decomposition, Held–Karp dynamic programming, standard local-search moves, necessary resource bounds and familiar learning formulations have prior literature. Their appearance in this project is not itself a novelty claim. OSRM, OpenStreetMap and comparison solvers remain the work of their respective authors.

Combining dispersion and road-sharing ideas is a research hypothesis. Scientific novelty requires a precise formulation and a defensible literature comparison. Empirical superiority requires experiments on a stated problem class; a favourable example or mathematically correct lower bound does not establish it.

## AI-assisted development

The later work includes AI-assisted code generation, debugging, test design, mathematical exploration and documentation. The owner directs the project and approves public claims and releases. AI-generated code and arguments are reviewed through tests, explicit assumptions, counterexamples and human judgement; assistance is not proof of correctness or ownership of unrelated material.
