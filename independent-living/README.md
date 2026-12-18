# Cognitive health and living at home in Finland

I compared the mean Cognitive Performance Scale (CPS) score with the percentage of residents aged 75 and over living at home. Using R and SQLite, I matched Finnish THL and Sotkanet records by municipality and year for 2017–2019. Higher CPS scores indicate greater cognitive impairment.

## Reproduce the workflow

Follow the [installation and data guide](ANALYSIS.md). Run these commands from this folder to create a synthetic example, test its output and see how aggregation can change the direction of a trend.

```sh
Rscript --vanilla THL_main.R --example
Rscript --vanilla test_analysis.R
python3 aggregation.py
```

[THL_main.R](THL_main.R) performs the analysis. The [SQLite queries](CognitivePerformanceAnalysis.sql) independently check the join. The [sensitivity analysis](sensitivity.R) compares the results before and after filling in missing observations.

## Results from the original Finnish files

| Sample | Municipalities | Municipality-years | Pearson’s r |
| --- | ---: | ---: | ---: |
| Observed pairs only | 182 | 456 | 0.092 |
| After filling gaps with municipal means | 183 | 549 | 0.106 |
| After also filtering outliers | 178 | 511 | 0.115 |

The association was weak under all three choices. The samples differ in coverage, and repeated observations from one municipality are related. These descriptive results cannot establish an effect on an individual. The [summary table](finland-summary.csv) contains aggregate statistics only.

## Original figures and code

- [Living at home](Rplot02.pdf) · [Mapping code](Map_Living_at_Home.R)
- [Cognitive performance](Rplot03.pdf) · [Mapping code](Map_CPS.R)
- [Relationship by year](Rplot06.pdf) · [By population group](Rplot07.pdf)

I developed the original R analysis in 2023. The portable example, checks and sensitivity comparison were prepared with AI assistance. The municipal input files are excluded.
