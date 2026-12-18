#!/usr/bin/env python3
"""Verification calculations for the support-subtensor classification.

All matrix ranks, determinants, and tensor identities are evaluated with
SymPy over the integers or rational functions.  The notation for the
representatives agrees with Table 1 of the manuscript.
"""

from collections import Counter
from itertools import combinations, permutations

from sympy import Matrix, Rational, expand, symbols

SUPPORT = (
    (0, 0, 0),
    (1, 2, 0),
    (2, 0, 1),
    (3, 2, 1),
    (0, 1, 2),
    (1, 3, 2),
    (2, 1, 3),
    (3, 3, 3),
)
P4 = tuple(permutations(range(4)))
P3 = tuple(permutations(range(3)))


def support_group():
    permutations_found = set()
    target = set(SUPPORT)
    for fp in P3:
        for pa in P4:
            for pb in P4:
                for pc in P4:
                    ps = (pa, pb, pc)
                    image = tuple(
                        tuple(ps[j][q[fp[j]]] for j in range(3)) for q in SUPPORT
                    )
                    if set(image) == target:
                        permutations_found.add(tuple(SUPPORT.index(x) for x in image))
    return permutations_found


def cube_group():
    """Return the permutations induced by the automorphisms of the cube."""
    bits = [(a // 2, a % 2, b % 2) for a, b, c in SUPPORT]
    permutations_found = set()
    for p in permutations(range(3)):
        for flip in range(8):
            image = []
            for x in bits:
                y = tuple(x[p[j]] ^ ((flip >> j) & 1) for j in range(3))
                q = (2 * y[0] + y[1], 2 * y[1] + y[2], 2 * y[2] + y[0])
                image.append(SUPPORT.index(q))
            permutations_found.add(tuple(image))
    return permutations_found


def orbit(mask, group):
    return {sum(1 << g[i] for i in range(8) if mask >> i & 1) for g in group}


def mask(words):
    return sum(1 << SUPPORT.index(tuple(map(int, w))) for w in words.split())


REPS = {
    "T8,1": "000 120 201 321 012 132 213 333",
    "T7,1": "120 201 321 012 132 213 333",
    "T6,1": "120 201 321 012 132 333",
    "T6,2": "120 201 321 132 213 333",
    "T6,3": "120 201 321 012 132 213",
    "T5,1": "120 201 321 012 333",
    "T5,2": "120 201 321 132 333",
    "T5,3": "120 201 321 132 213",
    "T4,1": "120 201 012 333",
    "T4,2": "120 201 321 132",
    "T4,3": "120 201 132 213",
    "T4,4": "120 321 132 213",
    "T4,5": "120 321 132 333",
    "T4,6": "120 201 321 333",
    "T3,1": "120 201 012",
    "T3,2": "120 201 321",
    "T3,3": "120 201 132",
    "T2,1": "120 201",
    "T2,2": "120 321",
    "T2,3": "120 213",
    "T1,1": "120",
}


def verify_orbits():
    """Check the symmetry group, cycle types, and support orbits."""
    group = support_group()
    assert len(group) == 48
    assert group == cube_group()
    cycle_types = Counter()
    for g in group:
        seen = set()
        cycles = []
        for i in range(8):
            if i not in seen:
                j = i
                length = 0
                while j not in seen:
                    seen.add(j)
                    length += 1
                    j = g[j]
                cycles.append(length)
        cycle_types[tuple(sorted(cycles))] += 1
    assert cycle_types == Counter(
        {
            (1,) * 8: 1,
            (1, 1, 1, 1, 2, 2): 6,
            (1, 1, 3, 3): 8,
            (2, 2, 2, 2): 13,
            (2, 6): 8,
            (4, 4): 12,
        }
    )
    unseen = set(range(1, 256))
    orbits = []
    while unseen:
        current_orbit = orbit(next(iter(unseen)), group)
        orbits.append(current_orbit)
        unseen -= current_orbit
    counts = {w: 0 for w in range(1, 9)}
    for current_orbit in orbits:
        counts[bin(next(iter(current_orbit))).count("1")] += 1
    assert [counts[w] for w in range(1, 9)] == [1, 3, 3, 6, 3, 3, 1, 1]
    assert len(orbits) == 21
    representative_orbits = [orbit(mask(s), group) for s in REPS.values()]
    assert len({min(current_orbit) for current_orbit in representative_orbits}) == 21
    assert set().union(*representative_orbits) == set(range(1, 256))
    # Every support of weight <=4 extends to some weight-five support.
    weight5 = [
        current_orbit
        for current_orbit in representative_orbits
        if bin(next(iter(current_orbit))).count("1") == 5
    ]
    for s in range(1, 256):
        if bin(s).count("1") <= 4:
            assert any(any(s & ~t == 0 for t in o) for o in weight5)
    return len(group), [counts[w] for w in range(1, 9)]


def vec(n, terms):
    v = Matrix.zeros(n, 1)
    for i, c in terms.items():
        v[i] = c
    return v


def outer3(a, b, c):
    return {
        (i, j, k): a[i] * b[j] * c[k]
        for i in range(a.rows)
        for j in range(b.rows)
        for k in range(c.rows)
        if a[i] * b[j] * c[k] != 0
    }


def add_tensor(*ts):
    out = {}
    for t in ts:
        for q, c in t.items():
            out[q] = expand(out.get(q, 0) + c)
    return {q: expand(c) for q, c in out.items() if expand(c) != 0}


def scale_tensor(c, t):
    return {q: expand(c * x) for q, x in t.items() if expand(c * x) != 0}


def support_tensor(words):
    return {tuple(map(int, w)): 1 for w in words.split()}


def multilinear_rank(words):
    terms = support_tensor(words)
    ranks = []
    for mode in range(3):
        M = Matrix.zeros(4, 16)
        for q, c in terms.items():
            other = [q[j] for j in range(3) if j != mode]
            M[q[mode], 4 * other[0] + other[1]] += c
        ranks.append(M.rank())
    return tuple(ranks)


def verify_tensor_identities():
    """Check multilinear ranks, degenerations, and the six-term decomposition."""
    mrank_62 = multilinear_rank(REPS["T6,2"])
    mrank_63 = multilinear_rank(REPS["T6,3"])
    assert mrank_62 == (3, 4, 4)
    assert mrank_63 == (4, 4, 4)
    t = symbols("t", nonzero=True)
    e = symbols("epsilon", nonzero=True)
    E = lambda d: vec(4, d)
    p1 = outer3(E({1: 1}), E({3: 1, 2: 1}), E({3: 1, 0: t}))
    p2 = scale_tensor(-1, outer3(E({1: 1, 3: -t}), E({3: 1}), E({3: 1, 0: t, 2: -t})))
    p3 = outer3(E({2: 1}), E({2: 1, 1: t}), E({3: 1, 1: 1}))
    p4 = outer3(E({2: 1, 3: -t}), E({2: -1, 0: t, 1: -t}), E({1: 1}))
    p5 = scale_tensor(-1, outer3(E({2: 1, 1: 1}), E({2: 1}), E({3: 1})))
    lhs = scale_tensor(1 / t, add_tensor(p1, p2, p3, p4, p5))
    rhs = add_tensor(
        support_tensor(REPS["T6,2"]),
        scale_tensor(
            t,
            add_tensor(
                outer3(E({3: 1}), E({3: 1}), E({0: 1, 2: -1})),
                scale_tensor(-1, outer3(E({3: 1}), E({0: 1, 1: -1}), E({1: 1}))),
            ),
        ),
    )
    assert add_tensor(lhs, scale_tensor(-1, rhs)) == {}

    ds = add_tensor(
        outer3(E({1: 1}), E({1: e, 2: 1, 3: e}), E({0: e**2, 2: e})),
        outer3(E({0: e, 2: 1}), E({1: 1}), E({2: e, 3: e**2})),
        scale_tensor(-1, outer3(E({2: 1}), E({2: 1}), E({1: e, 2: -1}))),
        scale_tensor(-1, outer3(E({1: e, 2: 1}), E({1: e, 2: 1}), E({2: 1}))),
        scale_tensor(e, outer3(E({2: 1, 3: e}), E({0: e, 2: 1}), E({1: 1}))),
    )
    err = add_tensor(
        outer3(E({1: 1}), E({1: 1}), E({0: 1})),
        outer3(E({1: 1}), E({3: 1}), E({0: 1})),
        outer3(E({3: 1}), E({0: 1}), E({1: 1})),
        outer3(E({0: 1}), E({1: 1}), E({3: 1})),
    )
    rhs = add_tensor(
        scale_tensor(e**2, support_tensor(REPS["T6,3"])), scale_tensor(e**3, err)
    )
    assert add_tensor(ds, scale_tensor(-1, rhs)) == {}

    terms = [
        outer3(E({1: 1, 3: 1}), E({1: 1, 3: -1}), E({1: 1, 3: -1})),
        outer3(E({1: 1}), E({2: 1}), E({0: 1, 1: -1, 2: -1, 3: 1})),
        outer3(E({2: 1}), E({0: 1, 1: 1, 2: -1, 3: -1}), E({1: 1})),
        outer3(E({2: 1, 3: 1}), E({2: 1, 3: 1}), E({3: 1, 2: -1})),
        outer3(E({0: 1, 1: 1, 2: 1, 3: 1}), E({1: 1}), E({2: 1})),
        outer3(E({1: 1, 2: 1, 3: 1}), E({1: 1, 2: -1, 3: -1}), E({1: -1, 2: -1, 3: 1})),
    ]
    assert add_tensor(*terms) == support_tensor(REPS["T7,1"])
    return mrank_62, mrank_63


def koszul(words, active_a):
    terms = support_tensor(words)
    m = len(active_a)
    pos = {a: i for i, a in enumerate(active_a)}
    pairs = list(combinations(range(m), 2))
    M = Matrix.zeros(len(pairs) * 4, m * 4)
    for (a, b, c), coef in terms.items():
        if a not in pos:
            continue
        aa = pos[a]
        for x in range(m):
            if x == aa:
                continue
            pair = tuple(sorted((aa, x)))
            sign = 1 if aa < x else -1
            M[pairs.index(pair) * 4 + c, x * 4 + b] += sign * coef
    return M


def verify_certificates():
    """Check the Koszul minors and commuting-extension obstructions."""
    cases = [
        (
            "T5,1",
            [0, 1, 2, 3],
            [1, 3, 6, 7, 11, 12, 13, 14, 17, 18, 20, 22, 24],
            [1, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15],
            13,
            1,
        ),
        (
            "T5,3",
            [0, 1, 2, 3],
            [1, 3, 6, 8, 13, 14, 15, 16, 17, 18, 19, 22, 24],
            [1, 2, 3, 4, 5, 6, 7, 11, 12, 13, 14, 15, 16],
            13,
            -1,
        ),
        (
            "T6,2",
            [1, 2, 3],
            [1, 2, 3, 4, 5, 6, 7, 8, 10, 12],
            [1, 2, 3, 4, 7, 8, 9, 10, 11, 12],
            10,
            1,
        ),
        (
            "T6,3",
            [0, 1, 2, 3],
            [1, 3, 6, 7, 8, 11, 13, 14, 15, 16, 17, 18, 19, 22],
            [1, 2, 3, 4, 5, 6, 7, 10, 11, 12, 13, 14, 15, 16],
            14,
            -1,
        ),
    ]
    certificate_results = []
    for name, a, rows, cols, rnk, det in cases:
        M = koszul(REPS[name], a)
        computed_rank = M.rank()
        assert computed_rank == rnk
        minor = M.extract([i - 1 for i in rows], [i - 1 for i in cols]).det()
        assert minor == det
        certificate_results.append((name, computed_rank, minor))

    X0 = Matrix([[0, 0, 1], [0, 0, 0], [0, 0, 0]])
    X1 = Matrix([[0, 0, 0], [0, 1, 0], [0, 0, 1]])
    X3 = Matrix([[0, 0, 0], [0, 0, 0], [1, 0, 0]])
    z0, z1, z2 = symbols("z0 z1 z2")
    C = z0 * (X1 * X3 - X3 * X1) - z1 * (X0 * X3 - X3 * X0) + z2 * (X0 * X1 - X1 * X0)
    assert expand(C.extract([0, 2], [0, 2]).det()) == -z0 * z2 - z1**2
    H = Matrix([[0, 0, Rational(-1, 2)], [0, -1, 0], [Rational(-1, 2), 0, 0]])
    obstruction_52 = H.det()
    assert obstruction_52 == Rational(1, 4)

    Y0 = Matrix([[0, 0, 0, 0], [0, 2, 0, -1], [0, 0, 0, 0], [0, 0, 0, 0]])
    Y1 = Matrix([[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 1, 0], [0, 2, 0, -1]])
    Y2 = Matrix([[1, 0, 0, 0], [0, -1, 0, 1], [0, 0, 0, 0], [0, 0, 0, 0]])
    C = z0 * (Y1 * Y2 - Y2 * Y1) - z1 * (Y0 * Y2 - Y2 * Y0) + z2 * (Y0 * Y1 - Y1 * Y0)
    assert expand(C.extract([1, 3], [1, 3]).det()) == -2 * (
        z0**2 + z0 * z1 + z0 * z2 + 2 * z1 * z2
    )
    H = Matrix([[-2, -1, -1], [-1, 0, -2], [-1, -2, 0]])
    obstruction_61 = H.det()
    assert obstruction_61 == 4
    return certificate_results, obstruction_52, obstruction_61


def main():
    group_order, orbit_counts = verify_orbits()
    mrank_62, mrank_63 = verify_tensor_identities()
    certificates, obstruction_52, obstruction_61 = verify_certificates()

    print(f"Support-preserving group order: {group_order}")
    print("Orbit counts by weight: " + ", ".join(map(str, orbit_counts)))
    print(f"Number of nonempty orbits: {sum(orbit_counts)}")
    print("Representatives cover all 255 nonempty supports")
    print()
    print(f"Multilinear rank of T6,2: {mrank_62}")
    print(f"Multilinear rank of T6,3: {mrank_63}")
    print()
    print("T6,2 degeneration: verified")
    print("T6,3 degeneration: verified")
    print("T7,1 six-term decomposition: verified")
    print()
    mode_names = {"T5,1": "A", "T5,3": "A", "T6,2": "A'", "T6,3": "A"}
    for name, rank, determinant in certificates:
        print(
            f"Koszul rank {name}/{mode_names[name]}: {rank}; "
            f"minor determinant: {determinant}"
        )
    print()
    print(f"T5,2 obstruction determinant: {obstruction_52}")
    print(f"T6,1 obstruction determinant: {obstruction_61}")
    print()
    print("All checks passed.")


if __name__ == "__main__":
    main()
