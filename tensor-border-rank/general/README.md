# General tensor computations in Python

These routines use exact rational arithmetic to study tensor rank, border rank and symmetries. The flattening and decomposition routines accept rectangular tensors of any order from two upwards. The Koszul and tableau routines work with three-way tensors.

## Run the examples

Use Python 3.8 or later. Run the following commands in this folder. They use the standard library.

```bash
python3 examples.py
python3 -m unittest -v
python3 check_archive.py
```

The first command shows two rank calculations, a comparison of symmetry groups and a tableau contraction. The second runs the tests. The last checks all 604 archived representatives and can take longer because it visits every support in each orbit.

## A four-term tensor

This is entry 33, counting from one, in the list of 34 three-way supports of weight four. Each displayed coordinate has coefficient one. Omitted coordinates have coefficient zero.

```python
from tensor_tools import Tensor

T = Tensor((3, 3, 3), {
    (0, 0, 0): 1, (0, 1, 1): 1,
    (1, 0, 2): 1, (2, 2, 0): 1,
})
print(T.mode_ranks())       # (3, 3, 3)
print(T.koszul_bound(1))    # (7, 4)
```

The ordinary flattenings give a lower bound of three. The first Koszul flattening has matrix rank seven, while each simple tensor contributes at most two to this matrix rank. The same bound on matrix rank persists under limits because it is defined by the vanishing of minors. Thus the border rank is at least $\lceil 7/2\rceil=4$. The four displayed terms give an upper bound of four on rank. Both ranks are therefore four over the complex numbers.

## Work with your own tensor

```python
from tensor_tools import Tensor

A = Tensor((2, 3, 4), {
    (0, 0, 0): "1/2", (0, 1, 1): -1,
    (1, 1, 2): 1, (1, 2, 3): "3/5",
})
print(A.mode_ranks())            # (2, 3, 4)
print(A.bounds())                # (4, 4)

B = Tensor.from_dense([[1, 2], [3, 6]])
print(B.verifies_decomposition([([1, 3], [1, 2])]))  # True
```

Use zero-based indices and integers, fractions or rational strings. In a tensor of order four, `T.flattening_rank([0, 2])` groups modes 0 and 2 as rows and modes 1 and 3 as columns. The pair from `bounds()` consists of a lower bound from the one-mode flattenings and an upper bound from the number of nonzero entries. Different bounds leave the exact ranks open.

## Why the same supports give 124 or 34 classes

A binary support of weight four is a choice of four occupied entries. In a 3 × 3 × 3 tensor there are 17,550 such choices. Relabelling the coordinates independently along each axis gives 124 classes. Allowing permutations of the three axes as well reduces the number to 34.

```python
from symmetry import representatives

for swap in (False, True):
    classes = list(representatives((3, 3, 3), 4, swap_modes=swap))
    print(len(classes), sum(size for support, size in classes))
# 124 17550
# 34 17550
```

Only equal-sized axes may be exchanged. These are permutation orbits. General invertible changes of basis give a different equivalence relation. The submitted paper uses the subgroup preserving the full matrix multiplication support.

## Files and provenance

| File | Purpose and original source |
| --- | --- |
| [tensor_tools.py](tensor_tools.py) | Exact elimination and flattenings adapted from `rank_subroutine.py` and `flat_rank.py`, with decomposition checks and a Koszul bound |
| [flat_rank.py](flat_rank.py) | Python 3 entry points for the earlier matrix, dense-array and YAML routines |
| [symmetry.py](symmetry.py) | Orbit and representative calculations adapted from `equivalent_tensors.py` and `new_non_equivalent_tensors2.py` |
| [tableaux.py](tableaux.py) | Fixed-coordinate determinant contractions based on `generalization.py` and the separate mode partitions in `subtensors_border_rank25.py` |
| [examples.py](examples.py) | Worked examples, including the first recorded input and slot permutations in `documents_2022.yaml` |
| [supports.json](supports.json) | Eleven original lists converted from dense binary arrays to zero-based occupied coordinates in the same order |
| [check_archive.py](check_archive.py) | Check orbit disjointness and complete coverage in each list |
| [test_tensor_tools.py](test_tensor_tools.py) | Tests for rational arithmetic, shapes, bounds, symmetry and input errors |

The archived lists contain 2 × 2 × 2 tensors of weights 2–8 and 3 × 3 × 3 tensors of weights 4–6. Weight four in the latter format appears under both symmetry conventions. To read a separate legacy YAML file, install PyYAML with `python3 -m pip install PyYAML` and run `python3 flat_rank.py path/to/tensors.yaml`.

These Python 3 adaptations of Mehrsa Faramani’s research scripts were prepared with AI assistance. They use a fixed choice of leading coordinates for tableau columns. A contraction value alone does not establish a lower bound. Searches over supports grow combinatorially, and the general routines do not determine exact rank in every case.
