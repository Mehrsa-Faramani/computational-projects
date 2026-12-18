"""Determinant contractions for small three-way tensors.

Based on the fixed leading coordinates of generalization.py and the
per-mode column lengths in subtensors_border_rank25.py. A column of
height h uses coordinates 0,...,h-1 throughout the calculation.
"""

from fractions import Fraction
from itertools import permutations, product, chain
from math import prod


def tableau_transpose(partition):
    """Turn a partition given by row lengths into its column lengths."""
    parts = tuple(partition)
    if (
        not parts
        or any(type(n) is not int or n < 1 for n in parts)
        or any(a < b for a, b in zip(parts, parts[1:]))
    ):
        raise ValueError("Use a nonincreasing sequence of positive integers.")
    return tuple(sum(n > i for n in parts) for i in range(parts[0]))


def index_to_evaluate(r, tr_tab):
    """Original column-by-column index enumeration from generalization.py."""
    perm_list = [list(permutations(range(r), i)) for i in tr_tab]
    return product(*perm_list)


def _column_sign(coordinates):
    # For coordinate vectors the original mode determinant is 0 or +/-1.
    if sorted(coordinates) != list(range(len(coordinates))):
        return 0
    inversions = sum(a > b for i, a in enumerate(coordinates) for b in coordinates[i + 1 :])
    return -1 if inversions % 2 else 1


def evaluate(tensor, columns, tau1, tau2, *, max_assignments=1_000_000):
    """Evaluate one fixed tableau contraction of a rational three-way tensor.

    columns contains the three lists of column heights. All have total d.
    tau1 and tau2 are permutations of the d slots, starting at zero.
    The value alone does not establish a rank or border-rank bound.
    """
    columns = tuple(tuple(col) for col in columns)
    if len(tensor.shape) != 3 or len(columns) != 3:
        raise ValueError("Supply three lists of heights for a three-way tensor.")
    for lengths, dimension in zip(columns, tensor.shape):
        if not lengths or any(
            type(h) is not int or not 1 <= h <= dimension for h in lengths
        ):
            raise ValueError("Column heights must be between 1 and the mode dimension.")
    degree = sum(columns[0])
    if not all(sum(c) == degree for c in columns):
        raise ValueError("Each tableau must have the same number of slots.")
    orders = (tuple(range(degree)), tuple(tau1), tuple(tau2))
    if any(
        any(type(i) is not int for i in order) or sorted(order) != list(range(degree))
        for order in orders
    ):
        raise ValueError("Invalid slot permutation.")
    blocks = []
    for mode, lengths in enumerate(columns):
        start = 0
        for height in lengths:
            blocks.append((mode, orders[mode][start : start + height]))
            start += height

    entries = tuple(tensor.entries.items())
    r = len(entries)
    if any(h > r for lengths in columns for h in lengths):
        return Fraction(0)
    # A repeated entry in a first-mode column gives determinant zero.
    count = prod(prod(range(r - h + 1, r + 1)) for h in columns[0])
    if count > max_assignments:
        raise ValueError(f"Need {count} assignments. Increase max_assignments explicitly.")
    total = Fraction(0)
    for index in index_to_evaluate(r, columns[0]):
        slots = tuple(chain.from_iterable(index))
        sign = 1
        for mode, block in blocks:
            sign *= _column_sign([entries[slots[i]][0][mode] for i in block])
            if not sign:
                break
        if sign:
            total += sign * prod(entries[i][1] for i in slots)
    return total
