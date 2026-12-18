"""Small binary supports under index relabellings and equal-size mode swaps.

Adapted from equivalent_tensors.py and new_non_equivalent_tensors2.py.
Adjacent swaps generate each symmetric group. A breadth-first traversal
avoids constructing the full Cartesian product of all permutations.
"""

from collections import deque
from itertools import combinations, product
from math import comb, prod

from tensor_tools import Tensor, validate_shape


def _generators(shape, swap_modes):
    for axis, n in enumerate(shape):
        for i in range(n - 1):
            yield axis, i, i + 1
    if swap_modes:
        for i, j in combinations(range(len(shape)), 2):
            if shape[i] == shape[j]:
                yield None, i, j


def _walk(seed, generators, limit):
    seen = {seed}
    queue = deque([seed])
    while queue:
        current = queue.popleft()
        for axis, a, b in generators:
            changed = []
            for point in current:
                q = list(point)
                if axis is None:
                    q[a], q[b] = q[b], q[a]
                elif q[axis] in (a, b):
                    q[axis] = a + b - q[axis]
                changed.append(tuple(q))
            image = tuple(sorted(changed))
            if image not in seen:
                if len(seen) >= limit:
                    raise ValueError(
                        "Orbit limit reached. Increase max_size for a larger search."
                    )
                seen.add(image)
                queue.append(image)
    return seen


def support_orbit(shape, support, *, swap_modes=True, max_size=100_000):
    """Return all equivalent binary supports as sorted tuples of coordinates."""
    shape = validate_shape(shape)
    points = tuple(tuple(p) for p in support)
    if type(max_size) is not int or max_size < 1:
        raise ValueError("max_size must be positive.")
    if len(set(points)) != len(points):
        raise ValueError("Duplicate coordinates in a binary support.")
    tensor = Tensor(shape, dict.fromkeys(points, 1))
    return _walk(
        tuple(sorted(tensor.entries)), tuple(_generators(shape, swap_modes)), max_size
    )


def representatives(shape, weight, *, swap_modes=True, max_supports=500_000):
    """Yield one support and its orbit size per class of the given weight."""
    shape = validate_shape(shape)
    size = prod(shape)
    if type(weight) is not int or not 0 <= weight <= size:
        raise ValueError("Weight must be an integer between zero and the number of cells.")
    if (
        type(max_supports) is not int
        or max_supports < 1
        or comb(size, weight) > max_supports
    ):
        raise ValueError(
            "Too many supports. Choose a smaller example or raise max_supports."
        )
    if weight == 0:
        yield (), 1
        return
    seen = set()
    generators = tuple(_generators(shape, swap_modes))
    cells = product(*map(range, shape))
    for seed in combinations(cells, weight):
        if seed not in seen:
            orbit = _walk(seed, generators, max_supports)
            seen.update(orbit)
            yield seed, len(orbit)
