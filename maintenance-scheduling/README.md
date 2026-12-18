# Field Service Scheduling and Route Planning

I scheduled 654 maintenance visits over 33 working days. Two days with 20 visits each could involve very different journeys. In week two, the furthest sites were 63.5 km apart on Monday and 5.9 km on Tuesday. How should the sites be grouped before deciding the order of visits?

[Explore the seven-week map](https://www.mehrsafaramani.com/weeks_1_to_7_map/autori_weeks_1_to_7_map.html) · [Continue to the delivery planner](../delivery-planner/)

## Reproduce the comparison

Run these commands from this folder. The Python scripts use the standard library.

```sh
python3 summary.py
python3 -m unittest -v
```

[workload.csv](workload.csv) gives counts and maximum straight-line separation for each working day, with Monday numbered 1. The first six weeks each have 100 entries. Week seven has 54 entries over three days. These are scheduled visits. The separation is a great-circle distance between the two furthest sites, rounded to 0.1 km. It does not measure the length of a driven route.

With the original daily exports, run `python3 summary.py --exports /path/to/exports`. The program checks all 33 files named `week_2_add_day1.csv` and so on, using latitude Y and longitude X. It prints only aggregate results.

## Try the scheduling method

The [R implementation](schedule.R) uses base R and [12 invented visits](example.csv). It needs no online directions service.

```sh
Rscript --vanilla schedule.R
Rscript --vanilla test_schedule.R
```

The example writes schedule.csv. The west, east and north groups each get a different day with four visits. To use your own input, run `Rscript --vanilla schedule.R input.csv 4,4,4 new-plan.csv`. Give each visit a unique ID, planar x and y coordinates relative to the depot, priority 0 or 1, and directed road segment IDs separated by a vertical bar.

1. Choose one representative journey per day. Start with a distant site, then choose a second site far from it. Subsequent choices maximise the determinant of the sample covariance matrix. The farthest-site rule resolves ties when points lie on a line.
2. Assign priority visits to days with available places. Score the overlap by dividing the number of shared segments by the length of the representative path raised to the power 1/16.
3. Fill spare places by comparing the other journeys with the representative. Add one to the overlap and divide by the candidate path length raised to the power 1/8. Length here counts distinct segments. The exponents are heuristic choices from my original R code.

The original study used R, Python, Folium and route information from the Google Maps Directions API. This adaptation of my priority_5.R script adds explicit capacities, unique segment counts, deterministic tie handling and tests. The example illustrates the grouping method. It cannot reconstruct the original daily assignments from aggregate data. The [next project](../delivery-planner/) adds directed travel times, vehicle constraints and visit sequencing.

I used AI assistance to prepare the portable code, documentation and tests. Private job files and routing credentials are excluded.
