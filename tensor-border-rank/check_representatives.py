"""Match two archived tensor lists to the paper's support orbits.

Run from any directory with Python 3.8 or later. Uses PyYAML and the
companion verification script. A match is under the symmetries preserving
the entire matrix multiplication support, not arbitrary basis changes.
"""
from itertools import product
from pathlib import Path

import yaml

from verify_subtensor_results import REPS, SUPPORT, cube_group, mask, orbit


def binary_support(tensor):
    """Read a 4 x 4 x 4 binary array in the order A, B, C."""
    if (len(tensor) != 4 or any(len(m) != 4 for m in tensor)
            or any(len(row) != 4 for m in tensor for row in m)):
        raise ValueError("Expected a 4 x 4 x 4 tensor")
    terms = set()
    for i, j, k in product(range(4), repeat=3):
        value = tensor[i][j][k]
        if value not in (0, 1):
            raise ValueError("All coefficients must be zero or one")
        if value:
            terms.add((i, j, k))
    if not terms or not terms.issubset(SUPPORT):
        raise ValueError("Expected a nonempty subset of the eight support terms")
    return sum(1 << SUPPORT.index(q) for q in terms)


def match_archive(data):
    group = cube_group()
    labels = {}
    for name, words in REPS.items():
        for support in orbit(mask(words), group):
            if support in labels:
                raise ValueError("Two manuscript representatives share an orbit")
            labels[support] = name
    if set(labels) != set(range(1, 256)):
        raise ValueError("The representatives must cover all 255 nonempty supports")
    columns = []
    for key in ("tensors", "tensors_22"):
        names = [labels[binary_support(t)] for t in data[key]]
        if len(names) != len(REPS) or set(names) != set(REPS):
            raise ValueError(f"{key} must cover each orbit exactly once")
        columns.append(names)
    if columns[0] != columns[1]:
        raise ValueError("The two lists do not agree in order up to symmetry")
    return columns[0]


if __name__ == "__main__":
    path = Path(__file__).with_name("matrix_multiplication_22_case_tensors.yaml")
    names = match_archive(yaml.safe_load(path.read_text(encoding="utf-8")))
    print("Archive index    Manuscript representative")
    for index, name in enumerate(names, start=1):
        print(f"{index:>13}    {name}")
    print("Both lists cover all 21 support orbits, once each.")
