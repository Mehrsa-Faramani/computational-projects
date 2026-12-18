"""Python 3 entry points for the original flat_rank.py and flat_rank2.py.

Usage: python3 flat_rank.py path/to/tensors.yaml
The optional YAML loader requires PyYAML. Core calculations use Fraction.
"""
from argparse import ArgumentParser

from tensor_tools import Tensor


def matrix_rank(a):
    """Compute a matrix rank by exact elimination without changing the input."""
    matrix = Tensor.from_dense(a)
    if len(matrix.shape) != 2:
        raise ValueError("A matrix is required.")
    return matrix.flattening_rank([0])


def flat_rank(m):
    """Maximum of the one-mode flattening ranks for a nested array."""
    return max(Tensor.from_dense(m).mode_ranks())


def flat_rank_yaml(file_name):
    """Read the 'tensors' list in the original binary-array file format."""
    import yaml

    with open(file_name, encoding="utf-8") as stream:
        data = yaml.safe_load(stream)
    if not isinstance(data, dict) or not isinstance(data.get("tensors"), list):
        raise ValueError("Expected a mapping containing a list named 'tensors'.")
    return [flat_rank(m) for m in data["tensors"]]


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("file", help="YAML file of nested tensor arrays")
    print(flat_rank_yaml(parser.parse_args().file))
