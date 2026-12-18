"""Synthetic demonstration of the effect of pooling groups."""
from statistics import mean

def slope(rows):
    x, y = zip(*rows)
    a, b = mean(x), mean(y)
    return sum((u-a)*(v-b) for u, v in rows) / sum((u-a)**2 for u in x)

a = [(85, 2.8), (86, 2.6), (87, 2.4)]
b = [(94, 3.8), (95, 3.6), (96, 3.4)]
assert slope(a) < 0 and slope(b) < 0 and slope(a+b) > 0
for rows in (a, b, a+b):
    print("Slope", round(slope(rows), 3))
