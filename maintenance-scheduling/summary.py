"""Reproduce the published daily totals or check the original local exports."""
from argparse import ArgumentParser
import csv
from collections import Counter
from itertools import combinations
from math import asin, cos, radians, sin, sqrt
from pathlib import Path
import re


def distance(a, b):
    """Great-circle distance in km, using a mean Earth radius of 6371 km."""
    lat, lon, other_lat, other_lon = map(radians, (*a, *b))
    h = sin((lat-other_lat)/2)**2 + cos(lat)*cos(other_lat)*sin((lon-other_lon)/2)**2
    return 12742 * asin(min(1, sqrt(h)))


def spread(points):
    return max((distance(a, b) for a, b in combinations(points, 2)), default=0.0)


def read_exports(directory):
    for path in sorted(directory.glob("week_*_add_day*.csv")):
        m = re.fullmatch(r"week_(\d+)_add_day(\d+)[.]csv", path.name)
        if not m:
            raise ValueError("Check daily file names.")
        with path.open(encoding="utf-8-sig", newline="") as stream:
            points = [(float(row["Y"]), float(row["X"])) for row in csv.DictReader(stream)]
        if any(not (-90 <= y <= 90 and -180 <= x <= 180) for y, x in points):
            raise ValueError("Invalid latitude or longitude.")
        yield (*map(int, m.groups()), len(points), round(spread(points), 1))


def check(rows):
    by_day = {(w, d): (n, km) for w, d, n, km in rows}
    expected = {(w, d) for w in range(1,8) for d in range(1, 4 if w == 7 else 6)}
    if set(by_day) != expected or len(rows) != len(expected):
        raise ValueError("Missing or repeated working day.")
    totals = Counter()
    for week, day, visits, km in rows:
        if visits != (18 if week == 7 else 20) or not 0 <= km <= 20016:
            raise ValueError("Unexpected count or spread.")
        totals[week] += visits
    return by_day, totals


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--exports", type=Path, help="Local folder of original daily CSVs")
    args = parser.parse_args()
    with Path(__file__).with_name("workload.csv").open(newline="") as stream:
        rows = [(int(r["week"]), int(r["weekday"]), int(r["entries"]), float(r["span_km"]))
                for r in csv.DictReader(stream)]
    by_day, totals = check(rows)
    if args.exports and check(list(read_exports(args.exports)))[0] != by_day:
        raise ValueError("Local files disagree with the published summary.")
    print(sum(totals.values()), "scheduled visits across", len(rows), "days")
    print("Weekly counts:", *[totals[w] for w in sorted(totals)])
    for d, name in enumerate(("Monday", "Tuesday"), 1):
        n, km = by_day[2, d]
        print("Week 2", name, "-", n, "visits,", km, "km maximum separation")
