import unittest
from summary import check, distance, spread


class ScheduleSummary(unittest.TestCase):
    def test_distance(self):
        self.assertAlmostEqual(distance((0, 0), (0, 1)), 111.195, places=3)
        self.assertAlmostEqual(distance((0, 179), (0, -179)), 222.39, places=2)
        self.assertEqual(spread([(1, 1)]), 0)
        self.assertEqual(spread([(1, 1), (1, 1)]), 0)

    def test_coverage(self):
        rows = [(w, d, 18 if w == 7 else 20, 1) for w in range(1, 8)
                for d in range(1, 4 if w == 7 else 6)]
        self.assertEqual(sum(check(rows)[1].values()), 654)
        for invalid in [rows[:-1], rows + rows[:1], rows[1:] + [(1, 1, 21, 12)]]:
            with self.assertRaises(ValueError):
                check(invalid)
