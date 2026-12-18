"""Run from this directory with python3 -m unittest -v."""
import unittest
from fractions import Fraction
from itertools import product
from math import comb

from check_archive import load_groups, check_group
from examples import four_term_example
from flat_rank import matrix_rank, flat_rank
from symmetry import representatives, support_orbit
from tableaux import evaluate, tableau_transpose
from tensor_tools import Tensor


class ExactRanks(unittest.TestCase):
    def test_rational_elimination_and_zero_column(self):
        rows = [[0, 0, "1/2"], [0, 2, 1], [0, 4, 2]]
        self.assertEqual(matrix_rank(rows), 2)
        self.assertEqual(rows[0][2], "1/2")

    def test_near_dependence(self):
        e = Fraction(1, 10**80)
        self.assertEqual(matrix_rank([[1, 1], [1, 1 + e]]), 2)

    def test_mode_ranks(self):
        t = Tensor((2, 3, 4), {(0, 0, 0): 1, (0, 1, 1): -1, (1, 1, 2): "1/2", (1, 2, 3): 5})
        self.assertEqual(t.mode_ranks(), (2, 3, 4))
        self.assertEqual(t.bounds(), (4, 4))

    def test_four_way_partition(self):
        t = Tensor((2, 3, 2, 3), {(i, j, i, j): 1 for i, j in product(range(2), range(3))})
        self.assertEqual(t.mode_ranks(), (2, 3, 2, 3))
        self.assertEqual(t.flattening_rank([0, 1]), 6)
        self.assertEqual(t.flattening_rank([0, 2]), 1)

    def test_dense_and_zero(self):
        self.assertEqual(flat_rank([[[1, 2]], [[2, 4]]]), 1)
        self.assertEqual(Tensor((2, 3, 4), {}).bounds(), (0, 0))

    def test_decomposition(self):
        t = Tensor.from_dense([[[2, 4], [3, 6]]])
        self.assertTrue(t.verifies_decomposition([([1], [2, 3], [1, 2])]))
        self.assertFalse(t.verifies_decomposition([([1], [2, 3], [1, 3])]))
        self.assertTrue(Tensor((1, 1), {}).verifies_decomposition([([1], [2]), ([-1], [2])]))

    def test_invalid_inputs(self):
        for data in ([[0], [0, 1]], [], [[1], [1, [2]]]):
            with self.assertRaises(ValueError):
                Tensor.from_dense(data)
        with self.assertRaises(ValueError):
            Tensor((1, 3, 2), {(0, 1, 2): 5})
        with self.assertRaises(TypeError):
            Tensor((2, 2), {(0, 0): 0.01})
        t = four_term_example()
        for modes in ([], [0, 1, 2], [-1], [0, 0]):
            with self.assertRaises(ValueError):
                t.flattening(modes)
        with self.assertRaises(ValueError):
            t.koszul_bound(3)
        with self.assertRaises(ValueError):
            t.verifies_decomposition([([1], [1], [1])])


class ThreeWayMethods(unittest.TestCase):
    def test_archive_example(self):
        f = four_term_example()
        group = next(g for g in load_groups() if len(g["supports"]) == 34)
        self.assertEqual(sorted(f.entries), list(map(tuple, group["supports"][32])))
        self.assertEqual(f.mode_ranks(), (3, 3, 3))
        self.assertEqual(f.koszul_bound(1), (7, 4))
        self.assertEqual(len(f.entries), 4)

    def test_simple_tensor_exterior_power(self):
        t = Tensor(
            (4, 2, 3),
            {
                (i, j, k): (i + 1) * (j - 1) * (k + 1)
                for i, j, k in product(range(4), range(2), range(3))
            },
        )
        for axis, n in enumerate(t.shape):
            for degree in range(n):
                self.assertEqual(t.koszul_bound(degree, axis), (comb(n - 1, degree), 1))

    def test_endpoints(self):
        t = Tensor((3, 2, 4), {(0, 0, 0): 1, (1, 0, 1): 1, (2, 0, 2): 1})
        self.assertEqual(t.koszul_bound(0), (1, 1))
        self.assertEqual(t.koszul_bound(2), (3, 3))

    def test_tableau(self):
        self.assertEqual(tableau_transpose((3, 3, 1)), (3, 2, 2))
        t = Tensor((2, 2, 1), {(0, 0, 0): 2, (0, 1, 0): 3, (1, 0, 0): -1, (1, 1, 0): 4})
        # Alternating both matrix modes yields twice the determinant.
        cols = ((2,), (2,), (1, 1))
        self.assertEqual(evaluate(t, cols, (0, 1), (0, 1)), 22)
        self.assertEqual(evaluate(t, cols, (1, 0), (0, 1)), -22)
        with self.assertRaises(ValueError):
            evaluate(t, cols, (1, 1), (0, 1))

    def test_orbits(self):
        reps = list(representatives((2, 2, 2), 4))
        self.assertEqual(len(reps), 6)
        self.assertEqual(sum(size for _, size in reps), 70)
        self.assertEqual(list(representatives((2, 3, 4), 0)), [((), 1)])
        self.assertEqual(len(support_orbit((2, 3, 4), [(1, 0, 0)])), 24)

    def test_groups_and_bad_supports(self):
        groups = load_groups()
        self.assertEqual(sum(len(g["supports"]) for g in groups), 604)
        self.assertEqual(check_group(groups[0]), 28)
        with self.assertRaises(ValueError):
            check_group(dict(groups[0], supports=groups[0]["supports"][:-1]))
        with self.assertRaises(ValueError):
            support_orbit((2, 2), [(0, 1), (0, 1)])
        with self.assertRaises(ValueError):
            list(representatives((3, 3, 3), 5, max_supports=5))


if __name__ == "__main__":
    unittest.main()
