"""An exact check of the W tensor using rational arithmetic."""
from fractions import Fraction
from itertools import product

triples = list(product(range(2), repeat=3))
limit = {idx: int(sum(idx) == 1) for idx in triples}
for t in (Fraction(1, 2), Fraction(1, 10), Fraction(1, 100)):
    # The numerator is (e0 + t e1)^tensor3 - e0^tensor3.
    tensor = {idx: (t ** sum(idx) - int(sum(idx) == 0)) / t for idx in triples}
    error = max(abs(tensor[i] - limit[i]) for i in triples)
    assert error == t
    print("t =", t, "maximum error =", error)
# Rows indexed by i and columns by (j,k) = (0,0), (0,1).
minor = limit[0,0,0]*limit[1,0,1] - limit[0,0,1]*limit[1,0,0]
assert minor == -1
