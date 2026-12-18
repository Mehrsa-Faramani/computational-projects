# Does filling in missing years change the descriptive correlation?
# Compare groups only after matching municipality AND year.
paired <- function(cps, home) {
  key <- c("Municipality", "Year")
  if (anyDuplicated(cps[key]) || anyDuplicated(home[key])) stop("Repeated municipality-year")
  merge(cps[c(key, "CPS_avg")], home[c(key, "Percentage")], by = key)
}

summarise_pairs <- function(data, label) {
  data <- data[complete.cases(data[c("CPS_avg", "Percentage")]), ]
  r <- if (nrow(data) > 1L && sd(data$CPS_avg) > 0 && sd(data$Percentage) > 0)
    cor(data$CPS_avg, data$Percentage) else NA_real_
  data.frame(sample = label, municipalities = length(unique(data$Municipality)),
             observations = nrow(data), pearson_r = r)
}

compare_samples <- function(observed, imputed, trimmed) {
  rbind(summarise_pairs(observed, "Observed pairs only"),
        summarise_pairs(imputed, "Municipal mean imputation"),
        summarise_pairs(trimmed, "After imputation and IQR filter"))
}
