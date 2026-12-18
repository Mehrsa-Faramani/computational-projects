"""Run three examples from the source archive, plus a rectangular tensor."""

from check_archive import load_groups
from tableaux import evaluate, tableau_transpose
from tensor_tools import Tensor


def four_term_example():
    """Entry 33 (one-based) of the archived list with 34 representatives."""
    return Tensor(
        (3, 3, 3),
        {
            (0, 0, 0): 1,
            (0, 1, 1): 1,
            (1, 0, 2): 1,
            (2, 2, 0): 1,
        },
    )


def main():
    tensor = four_term_example()
    print("Three ordinary flattenings:", tensor.mode_ranks())
    rank, lower = tensor.koszul_bound(1)
    print("First Koszul flattening rank:", rank)
    print("Border-rank lower bound:", lower)
    print("Coordinate upper bound:", len(tensor.entries))

    rectangular = Tensor(
        (2, 3, 4),
        {
            (0, 0, 0): "1/2",
            (0, 1, 1): -1,
            (1, 1, 2): 1,
            (1, 2, 3): "3/5",
        },
    )
    print("Rectangular example, mode ranks:", rectangular.mode_ranks())
    print("Rectangular example, lower and upper bounds:", rectangular.bounds())

    for group in load_groups():
        if group["shape"] == [3, 3, 3] and group["weight"] == 4:
            label = "including mode swaps" if group["swap_modes"] else "fixed modes"
            print(f"Weight-four representatives ({label}):", len(group["supports"]))

    # First degree-six experiment in documents_2022.yaml. Use its recorded
    # input, partitions and slot permutations with the fixed-coordinate rule.
    original = Tensor(
        (3, 3, 3),
        {
            (0, 0, 0): 1,
            (0, 1, 1): 1,
            (1, 0, 2): 1,
            (2, 2, 1): 1,
        },
    )
    partitions = [(2, 2, 2), (3, 2, 1), (3, 2, 1)]
    columns = [tableau_transpose(p) for p in partitions]
    value = evaluate(original, columns, (0, 5, 4, 2, 1, 3), (3, 2, 4, 5, 0, 1))
    print("Degree-six tableau contraction:", value)


if __name__ == "__main__":
    main()
