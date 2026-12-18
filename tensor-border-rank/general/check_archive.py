"""Verify every archived support and check that each list covers its full class."""
from json import loads
from math import comb, prod
from pathlib import Path

from symmetry import support_orbit


def load_groups():
    data = Path(__file__).with_name("supports.json")
    return loads(data.read_text(encoding="utf-8"))


def check_group(group):
    shape = tuple(group["shape"])
    weight = group["weight"]
    seen = set()
    for points in group["supports"]:
        if len(points) != weight:
            raise ValueError("A support has the wrong weight.")
        orbit = support_orbit(shape, points, swap_modes=group["swap_modes"])
        if not orbit.isdisjoint(seen):
            raise ValueError(f"Overlapping orbits for {shape} at weight {weight}")
        seen.update(orbit)
    if len(seen) != comb(prod(shape), weight):
        raise ValueError(f"Incomplete coverage for {shape} at weight {weight}")
    return len(seen)


if __name__ == "__main__":
    groups = load_groups()
    for group in groups:
        size = check_group(group)
        modes = "permutable" if group["swap_modes"] else "fixed"
        print(
            f"{group['shape']}  weight {group['weight']}  modes {modes:10}  "
            f"{len(group['supports']):3} representatives  {size:6} supports"
        )
