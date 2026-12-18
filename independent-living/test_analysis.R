# Run the synthetic pipeline first, then check files, missing values and joins.
source("sensitivity.R")
source("example_data.R")
raw <- paired(rai_cps, sotkanet)
stopifnot(nrow(raw) == 75L, sum(complete.cases(raw)) == 73L)
duplicate <- rbind(rai_cps, rai_cps[1, ])
stopifnot(inherits(try(paired(duplicate, sotkanet), silent = TRUE), "try-error"))
stopifnot(nrow(paired(rai_cps, transform(sotkanet, Year = Year + 10))) == 0L)
stopifnot(is.na(summarise_pairs(transform(raw, Percentage = 90), "constant")$pearson_r))
folder <- "results/example"
result <- read.csv2(file.path(folder,"merged_data.csv"), dec = ".")
tab <- read.csv(file.path(folder,"sensitivity.csv"))
stopifnot(nrow(result) == 75, length(unique(result$Municipality)) == 25,
          !anyDuplicated(result[c("Year","Municipality")]),
          !anyNA(result), all(tab$observations[1:2] == c(73,75)),
          abs(tab$pearson_r[2] - cor(result$Percentage,result$CPS_avg)) < 1e-10)
for (v in c("Percentage","CPS_avg","Count")) {
  table <- if (v == "CPS_avg") rai_cps else sotkanet
  missing <- which(is.na(table[[v]]))
  town <- table$Municipality[missing]
  mean_value <- mean(table[[v]][table$Municipality == town], na.rm = TRUE)
  i <- result$Municipality == town & result$Year == table$Year[missing]
  stopifnot(sum(i) == 1, abs(result[[v]][i] - mean_value) < 1e-10)
}
stopifnot(length(list.files(folder, pattern = "[.]pdf$")) >= 6)
cat("Matched all 75 synthetic records and verified the three imputations.\n")
