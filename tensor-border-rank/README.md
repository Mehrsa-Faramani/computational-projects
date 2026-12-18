# Tensor rank and border rank

How many simple tensors are needed to express a given tensor? Can we use fewer if we allow a limit? I study these questions using exact linear algebra and symmetry.

## General Python tools

Use the [Python guide](general/) to start with your own tensor. The [core routines](general/tensor_tools.py) compute flattening ranks and check proposed decompositions for rectangular tensors of any order from two upwards, using rational arithmetic. For three-way tensors, the package also includes Koszul flattenings and [tableau contractions](general/tableaux.py).

Run the [worked examples](general/examples.py) and [tests](general/test_tensor_tools.py) from this directory with Python 3.8 or later.

```bash
cd general
python3 examples.py
python3 -m unittest -v
```

In one example, all three ordinary flattenings have rank 3. A Koszul flattening gives a lower bound of 4 on border rank. The four terms of the tensor give the matching upper bound, so its rank and border rank are both 4.

The [archived data](general/supports.json) contain 604 entries across 11 lists. The [symmetry routines](general/symmetry.py) explain why the same 17,550 four-entry supports in a 3 × 3 × 3 array give 124 classes when the axes stay fixed and 34 when the axes can also be permuted. Run [check_archive.py](general/check_archive.py) to verify complete coverage and disjointness within each list.

## Application to 2 × 2 matrix multiplication

What happens to the rank and border rank of the 2 × 2 matrix multiplication tensor when we remove some of its eight terms? In September 2026, I submitted *Rank and Border Rank of Support Subtensors of 2 × 2 Matrix Multiplication*. The paper classifies the 255 nonempty supports into 21 orbits under the symmetries preserving the full support and determines the rank and complex border rank for each case.

The [verification guide](VERIFICATION.md) gives the commands and expected output. The [paper verification script](verify_subtensor_results.py) checks the orbit enumeration, tensor identities and selected lower bounds using exact arithmetic. You can also [check the two archived lists](check_representatives.py) of [representative tensors](matrix_multiplication_22_case_tensors.yaml) against the numbering in the manuscript.

## Earlier computations

Browse the three original computation tables below.

[Table 1](table-1.png) · [Table 2](table-2.png) · [Table 3](table-3.png)

The separate [degeneration example](degeneration.py) illustrates the definition of border rank. Run `python3 degeneration.py` from the `tensor-border-rank` directory to check the difference quotient of the tensor cube of e₀ + t e₁ at zero. For nonzero t this quotient is a sum of two simple tensors. In the limit a nonzero 2 × 2 flattening minor gives the matching lower bound of two. This example does not verify the individual table entries.
