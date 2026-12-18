# Cognitive health and living at home in Finland

How does the share of residents aged 75 and over living at home relate to the mean Cognitive Performance Scale (CPS) score in the same municipality? I matched THL and Sotkanet observations by municipality and year for 2017–2019. The analysis covers 183 municipalities with three observations each.

The correlation was weak and positive (Pearson’s *r* = 0.106 across 549 observations). After applying the same outlier rule to both indicators, 511 observations remained and *r* was 0.115. Higher CPS scores indicate greater cognitive impairment. These municipal averages cannot tell us whether living at home affects an individual’s cognitive health.

## Try the analysis

From the directory containing [THL_main.R](THL_main.R), install the packages once in R.

```r
install.packages(c("dplyr", "tidyr", "ggplot2", "psych", "sf", "DBI", "RSQLite"))
```

Then run the example from a terminal.

```sh
Rscript --vanilla THL_main.R --example
Rscript --vanilla test_analysis.R
```

[example_data.R](example_data.R) creates 25 fictitious municipalities, three years of measurements and a simple grid of boundaries. The script checks that R and SQLite return the same 75 rows and writes the figures and tables to `results/example/`. The example demonstrates the calculations. Its numerical results have no interpretation for Finland.

## How the analysis works

1. [THL_main.R](THL_main.R) reads the indicators and replaces missing values with the mean of the available years for the same municipality. This can reduce year-to-year variation.
2. [Map_CPS.R](Map_CPS.R) and [Map_Living_at_Home.R](Map_Living_at_Home.R) calculate municipal means separately and join each to the boundary file. Each map uses all available municipalities for its indicator. Grey areas have no matched value.
3. [sql.R](sql.R) loads the cleaned observations into an in-memory SQLite database and runs [CognitivePerformanceAnalysis.sql](CognitivePerformanceAnalysis.sql). The join uses both municipality and year. The script checks the result against the independent R merge and stops if they differ.
4. The main script fits a linear regression on the full matched data. For a sensitivity check it excludes observations more than 1.5 interquartile ranges below the first quartile or above the third quartile of either indicator. It then recalculates the correlation and plots the filtered observations by year and by quintile of the number of residents aged 75 and over living at home.

Each municipality-year receives equal weight. The regression is descriptive. Observations from the same municipality may be related across years, and the fitted model does not account for that dependence.

## Run with the Finnish data

The original source files are separate from the code. Put the following exports in a local `data/` directory, or set `THL_DATA_DIR` to their directory.

| File | Expected structure |
| --- | --- |
| `RAI-CPS-1.csv` | THL municipal RAI data, semicolon-separated, with year, municipality and average CPS. The original export repeats the header. |
| `sotkanet-living at home.csv` | [Sotkanet](https://sotkanet.fi/) indicator 1570, semicolon-separated without a header. Columns in order are description, indicator ID, municipality, code, gender, year, percentage and count. The analysis uses the combined category. |
| `kunta1000k_2017.csv` | Optional [Finnish municipal boundaries](https://www.paikkatietohakemisto.fi/geonetwork/srv/eng/catalog.search#/metadata/b4693808-0f3b-4d5e-b366-c410b680ac19) with municipality name in `nimi` and well-known text geometry in `geom`. Without boundaries the script skips the two maps. |

```sh
Rscript --vanilla THL_main.R
```

The script saves results under `results/finland/`. The archived inputs contain 194 municipality names in the CPS file and 309 in the living-at-home file. The exact name and year match retains 183 municipalities. Differences in spelling or municipal boundaries can affect coverage.

## Sensitivity to missing values

[sensitivity.R](sensitivity.R) retains the observed pairs before imputation and writes all three comparisons to `sensitivity.csv` in the run folder. The original data gave 456 complete pairs and a correlation of 0.092. The [Finnish summary](finland-summary.csv) provides the three reference results. The [example checks](test_analysis.R) verify missing-value replacement, unique keys, year matching and the resulting statistics on synthetic data.

## About the code

I originally developed the analysis in R in 2023. This edition gives the map scripts descriptive filenames, removes duplicate data imports and adds the runnable example. The SQL comparison corrects an early draft that joined observations by municipality alone. The R merge already included the year. The revised workflow reproduces the original merged table and both correlations.

Mehrsa Faramani
