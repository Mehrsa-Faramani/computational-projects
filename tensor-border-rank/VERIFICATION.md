# Verifying the support subtensors of 2 × 2 matrix multiplication

**Mehrsa Faramani** · *Rank and Border Rank of Support Subtensors of 2 × 2 Matrix Multiplication* · Submitted in 2026

The usual formula for multiplying two 2 × 2 matrices uses eight scalar multiplications. Keeping any nonempty subset gives 255 possible supports. Under the 48 symmetries preserving the full support, these fall into 21 orbits.

## Reproduce the calculations

[verify_subtensor_results.py](verify_subtensor_results.py) is the Python script accompanying the submitted manuscript. It checks the symmetry group, the representatives in Table 1, two degenerations, a six-term decomposition, Koszul minors and two commuting-extension calculations. The program uses exact symbolic arithmetic. The arguments establishing the rank and border rank bounds are in the manuscript.

Use Python 3.8 or later with SymPy and PyYAML. From this folder, run the following commands with Python assertions enabled. Avoid the `-O` and `-OO` flags, which disable the verification assertions.

```bash
python3 -m pip install -r requirements.txt
python3 verify_subtensor_results.py
python3 check_representatives.py
```

## Compare the earlier computations

The original [tensor file](matrix_multiplication_22_case_tensors.yaml) contains two lists of 21 binary arrays of shape 4 × 4 × 4. The array index need not match the order of Table 1. For example, entries 7 and 8 in each list correspond to T5,3 and T5,2 respectively.

[check_representatives.py](check_representatives.py) is an additional check prepared for this repository with AI assistance. It matches each array to a manuscript representative under the symmetries of the full support. It checks that both lists contain exactly one member of each orbit and agree in order up to symmetry.

## Expected output from the manuscript script

```text
Support-preserving group order: 48
Orbit counts by weight: 1, 3, 3, 6, 3, 3, 1, 1
Number of nonempty orbits: 21
Representatives cover all 255 nonempty supports

Multilinear rank of T6,2: (3, 4, 4)
Multilinear rank of T6,3: (4, 4, 4)

T6,2 degeneration: verified
T6,3 degeneration: verified
T7,1 six-term decomposition: verified

Koszul rank T5,1/A: 13; minor determinant: 1
Koszul rank T5,3/A: 13; minor determinant: -1
Koszul rank T6,2/A': 10; minor determinant: 1
Koszul rank T6,3/A: 14; minor determinant: -1

T5,2 obstruction determinant: 1/4
T6,1 obstruction determinant: 4

All checks passed.
```
