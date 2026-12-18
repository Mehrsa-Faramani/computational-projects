"""Exact flattenings and decomposition checks for finite rational tensors.

Python 3 edition of the elimination and tensor routines in flat_rank.py,
flat_rank2.py and rank_subroutine.py. Mode indices start at zero.
"""

from fractions import Fraction
from itertools import combinations, product
from math import comb
from types import MappingProxyType


def _rational(value):
    if isinstance(value, bool) or not isinstance(value, (int, str, Fraction)):
        raise TypeError("Use integers, Fraction objects or rational strings, e.g. '2/3'.")
    return Fraction(value)


def validate_shape(shape):
    shape = tuple(shape)
    if len(shape) < 2 or any(type(n) is not int or n <= 0 for n in shape):
        raise ValueError("Use two or more positive integer dimensions.")
    return shape


def _matrix_rank(rows):
    """Gaussian elimination over Q on sparse rows, with exact pivots."""
    pivots = {}
    for original in rows:
        row = dict(original)
        while row:
            column = min(row)
            value = row[column]
            if column not in pivots:
                pivots[column] = {j: x / value for j, x in row.items()}
                break
            for j, x in pivots[column].items():
                residual = row.get(j, 0) - value * x
                if residual:
                    row[j] = residual
                else:
                    row.pop(j, None)
    return len(pivots)


class Tensor:
    """Sparse tensor with exact coefficients, keyed by zero-based coordinates."""

    def __init__(self, shape, entries):
        self.shape = validate_shape(shape)
        clean = {}
        for index, value in entries.items():
            index = tuple(index)
            if len(index) != len(self.shape) or any(
                type(i) is not int or not 0 <= i < n for i, n in zip(index, self.shape)
            ):
                raise ValueError(f"Coordinate {index} is outside shape {self.shape}.")
            value = _rational(value)
            if value:
                clean[index] = value
        self.entries = MappingProxyType(clean)

    @classmethod
    def from_dense(cls, data):
        """Convert nested lists or tuples, checking the dimensions at every level."""
        entries = {}

        def visit(node, path):
            if not isinstance(node, (list, tuple)):
                x = _rational(node)
                if x:
                    entries[path] = x
                return ()
            if not node:
                raise ValueError("Empty dimensions are not allowed.")
            shapes = {visit(child, path + (i,)) for i, child in enumerate(node)}
            if len(shapes) != 1:
                raise ValueError("The nested input must be rectangular.")
            return (len(node),) + shapes.pop()

        shape = visit(data, ())
        return cls(shape, entries)

    def flattening(self, row_modes):
        """Return nonzero rows, labelled by index tuples, of any bipartition."""
        row_modes = tuple(row_modes)
        modes = range(len(self.shape))
        if (
            not row_modes
            or len(row_modes) >= len(self.shape)
            or any(type(i) is not int or i not in modes for i in row_modes)
            or len(set(row_modes)) != len(row_modes)
        ):
            raise ValueError("Choose a nonempty proper subset of distinct modes.")
        col_modes = [i for i in modes if i not in row_modes]
        rows = {}
        for index, x in self.entries.items():
            row = tuple(index[i] for i in row_modes)
            col = tuple(index[i] for i in col_modes)
            rows.setdefault(row, {})[col] = x
        return rows

    def flattening_rank(self, row_modes):
        """Rank over Q of the matrix with these modes indexing the rows."""
        return _matrix_rank(self.flattening(row_modes).values())

    def mode_ranks(self):
        """One matrix rank for each one-mode flattening."""
        return tuple(self.flattening_rank([i]) for i in range(len(self.shape)))

    def bounds(self):
        """Return L, U with L <= complex border rank <= tensor rank <= U."""
        return max(self.mode_ranks()), len(self.entries)

    def verifies_decomposition(self, terms):
        """Check equality with a sum of outer products of rational vectors.

        A term is one vector for each mode. Absorb any scalar into one vector.
        """
        remainder = dict(self.entries)
        for term in terms:
            vectors = tuple(tuple(v) for v in term)
            if tuple(map(len, vectors)) != self.shape:
                raise ValueError(
                    "Each term must have one vector of the right size per mode."
                )
            factors = []
            for vector in vectors:
                values = map(_rational, vector)
                factors.append([(i, x) for i, x in enumerate(values) if x])
            for components in product(*factors):
                index = tuple(i for i, _ in components)
                coefficient = Fraction(1)
                for _, value in components:
                    coefficient *= value
                remainder[index] = remainder.get(index, 0) - coefficient
        return not any(remainder.values())

    def koszul_bound(self, degree, mode=0):
        """Return (matrix rank, border-rank lower bound) for a three-way tensor.

        Wedge on A, the chosen mode. The other modes B and C retain their
        order. The map is B* x exterior^p A -> C x exterior^(p+1) A, with
        tensor products understood. A simple tensor contributes at most
        binomial(dim(A) - 1, p) to the matrix rank.
        """
        if len(self.shape) != 3 or type(mode) is not int or mode not in range(3):
            raise ValueError("Choose mode 0, 1 or 2 of a three-way tensor.")
        n = self.shape[mode]
        if type(degree) is not int or not 0 <= degree < n:
            raise ValueError("The degree must be between zero and dim(A) - 1.")
        other = [i for i in range(3) if i != mode]
        rows = {}
        for index, x in self.entries.items():
            i, j, k = index[mode], index[other[0]], index[other[1]]
            for subset in combinations((u for u in range(n) if u != i), degree):
                # Sign of sorting e_i wedged on the left of the ordered subset.
                position = sum(u < i for u in subset)
                target = subset[:position] + (i,) + subset[position:]
                rows.setdefault((k, target), {})[j, subset] = (-1) ** position * x
        rank = _matrix_rank(rows.values())
        divisor = comb(n - 1, degree)
        return rank, (rank + divisor - 1) // divisor
