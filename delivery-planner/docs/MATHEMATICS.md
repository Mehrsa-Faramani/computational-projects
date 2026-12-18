# Mathematical overview

## Spatial dispersion and road-sharing

For planar points $x_1,\ldots,x_n$, the population covariance is

$$
\Sigma=\frac1n\sum_i(x_i-\bar x)(x_i-\bar x)^T.
$$

Its determinant measures two-dimensional spread but vanishes on a straight line, however long that line is. Trace and individual directions therefore provide complementary information. Coordinate projection and consistent units matter. latitude and longitude degrees are not metres. Normalised covariance can decrease when an interior point is added, so its marginal change is not automatically an insertion-cost bound or a submodular reward.

Shared-road similarity compares road segments used by journeys. It can reveal a corridor that coordinate proximity misses, especially around bridges and other restricted connections. Direction, edge weights, alternative shortest paths and higher-order sharing affect the definition. A chosen fractional exponent changes how the score treats large and small overlaps. No universally optimal exponent or historical novelty is established here.

These were the original research directions. The current operational engine's later multi-route capacity repair does not use a hidden trained covariance/shared-road model. Research ideas and production mechanisms must be assessed separately.

## Conservative geometric lower bounds

For a closed Euclidean tour through a planar point set, using **population** covariance and including the depot among the required points, the research notes derive

$$
L\ge P(\operatorname{conv}X)\ge
2\int_0^\pi\sqrt{u_\theta^T\Sigma u_\theta}\,d\theta
\ge\max\{4\sqrt{\operatorname{tr}\Sigma},\;2\pi\det(\Sigma)^{1/4}\}.
$$

The fourth root gives length units. It is not a proof of the best exponent for clustering. The proofs use established width/variance and perimeter arguments, and do not claim these elementary ingredients as new. A directed-cost bound additionally needs a verified scale $\beta$ satisfying $c_{ij}\ge\beta\|x_i-x_j\|$ for every finite arc. A weak scale can make the bound unhelpful.

## Operational optimisation



The JavaScript engine combines construction and local improvement under the scenario's operational constraints. It accounts for asymmetric arcs when reversing an ordered route. A bounded capacity-repair stage uses necessary resource bounds to identify whether multiple rounds must participate, followed by a limited search. A necessary capacity condition is not a sufficient schedule-feasibility certificate. Search must still check service windows, warehouse eligibility, working time, inventory, locks and full vehicle-day effects.

The current general planner is heuristic. Small-subproblem exact solutions and local bounds do not certify its full multi-day plan.
