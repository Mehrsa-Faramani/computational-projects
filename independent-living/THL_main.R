# -----------------------------------------------------
# Cognitive health and independent living in Finland, 2017-2019
# Mehrsa Faramani | Municipal analysis using THL and Sotkanet data
# -----------------------------------------------------
# 1. SETUP ----
library(dplyr)
library(ggplot2)
library(psych)

# Run from this directory. The optional example uses invented municipalities.
example_run <- "--example" %in% commandArgs(trailingOnly = TRUE)
input_dir <- Sys.getenv("THL_DATA_DIR", "data")
output_dir <- file.path("results", if (example_run) "example" else "finland")
dir.create(output_dir, showWarnings = FALSE, recursive = TRUE)
result_path <- function(name) file.path(output_dir, name)

# 2. DATA IMPORT ----
if (example_run) {
  source("example_data.R")
  message("Running with synthetic data. Map layouts are illustrative.")
} else {
  input <- function(name) file.path(input_dir, name)
  # The 2017-2019 CPS export has a repeated header.
  rai_cps <- read.csv(input("RAI-CPS-1.csv"), sep = ";", colClasses = "character")
  names(rai_cps) <- c("Year", "Municipality", "CPS_avg")
  rai_cps <- rai_cps[tolower(rai_cps$Year) != "year", ]
  rai_cps$Year <- as.integer(rai_cps$Year)
  rai_cps$CPS_avg <- as.numeric(rai_cps$CPS_avg)
  sotkanet <- read.csv(input("sotkanet-living at home.csv"), header = FALSE, sep = ";")
  names(sotkanet) <- c("Description", "File_ID", "Municipality", "Municipality_Code",
                       "Gender_Info", "Year", "Percentage", "Count")
  boundaries <- if (file.exists(input("kunta1000k_2017.csv"))) {
    read.csv(input("kunta1000k_2017.csv"), stringsAsFactors = FALSE)
  } else NULL
}

sotkanet <- filter(sotkanet, File_ID == 1570, Gender_Info == "combined", Year %in% 2017:2019)
rai_cps <- filter(rai_cps, Year %in% 2017:2019)
for (data in list(rai_cps, sotkanet)) {
  stopifnot(nrow(data) > 0, !anyNA(data$Municipality),
            !anyDuplicated(data[c("Municipality", "Year")]))
}

# 3. DATA CLEANING ----
source("sensitivity.R")
observed <- paired(rai_cps, sotkanet)
# Identify columns with NA values in rai_cps dataset
na_columns_rai_cps <- colnames(rai_cps)[apply(rai_cps, 2, function(x) any(is.na(x)))]
cat("Columns with NA values in rai_cps dataset:", paste(na_columns_rai_cps, collapse=", "), "\n")

# Function to replace NA with the mean of values for the same Municipality
replace_na_with_mean_by_municipality <- function(data, column_name) {
  data %>%
    group_by(Municipality) %>%
    mutate(across(all_of(column_name), function(x) {
      if (all(is.na(x))) return(x)
      replace(x, is.na(x), mean(x, na.rm = TRUE))
    })) %>%
    ungroup()
}

# Replace NA values in rai_cps$CPS_avg with mean for the same Municipality
rai_cps <- replace_na_with_mean_by_municipality(rai_cps, "CPS_avg")

# Replace NA values in sotkanet$Percentage and sotkanet$Count with mean for the same Municipality
sotkanet <- replace_na_with_mean_by_municipality(sotkanet, "Percentage")
sotkanet <- replace_na_with_mean_by_municipality(sotkanet, "Count")

# Maps use each indicator's coverage before the inner join.
if (!is.null(boundaries)) {
  library(sf)
  source("Map_CPS.R")
  source("Map_Living_at_Home.R")
} else {
  message("No municipal boundaries supplied. Skipping the two maps.")
}

# 4. DATA MERGING ----
home_columns <- c("Municipality", "Year", "Municipality_Code", "Percentage", "Count")
merged_data <- merge(rai_cps, sotkanet[, home_columns], by = c("Municipality", "Year"))
merged_data <- merged_data[, c("Municipality", "Municipality_Code", "Year", "CPS_avg", "Percentage", "Count")]

stopifnot(nrow(merged_data) > 0, !anyNA(merged_data[c("CPS_avg", "Percentage")]))
write.table(merged_data, result_path("merged_data.csv"), row.names = FALSE,
            na = "", quote = FALSE, sep = ";")

# Check that the SQLite join agrees with the R merge.
source("sql.R")
sql_data <- join_in_sqlite(rai_cps, sotkanet)
sort_rows <- function(data) {
  data <- data[order(data$Municipality, data$Year), names(merged_data)]
  rownames(data) <- NULL
  data
}
stopifnot(isTRUE(all.equal(sort_rows(merged_data), sort_rows(sql_data))))
message("R and SQLite agree on ", nrow(merged_data), " municipality-year records.")

# 5. DATA EXPLORATION ----
# Descriptive statistics for CPS_avg, Percentage, and Count grouped by Year
print(describeBy(merged_data[, c("CPS_avg", "Percentage", "Count")], group = merged_data$Year))

plot_trends <- function(data, filename) {
  long_data <- tidyr::pivot_longer(data, c(CPS_avg, Percentage, Count),
                                   names_to = "variable", values_to = "value")
  p <- ggplot(long_data, aes(x = Year, y = value, group = Municipality, colour = variable)) +
    geom_line(alpha = 0.3) +
    geom_point(size = 1) +
    facet_grid(variable ~ ., scales = "free_y") +
    scale_x_continuous(breaks = 2017:2019) +
    scale_color_brewer(palette = "Set1") +
    theme_minimal() +
    labs(title = "Municipal trends by year", x = "Year", y = "Value")
  ggsave(result_path(filename), p, width = 8, height = 7)
}
plot_trends(merged_data, "trends.pdf")

# Define function to identify outliers
find_outliers <- function(data) {
  Q1 <- quantile(data, 0.25)
  Q3 <- quantile(data, 0.75)
  IQR <- Q3 - Q1
  lower_bound <- Q1 - 1.5 * IQR
  upper_bound <- Q3 + 1.5 * IQR
  return(data < lower_bound | data > upper_bound)
}

# Identify outliers for each column
outliers_CPS_avg <- find_outliers(merged_data$CPS_avg)
outliers_Percentage <- find_outliers(merged_data$Percentage)

# Filter rows without outliers
merged_data_cleaned <- merged_data[!(outliers_CPS_avg | outliers_Percentage ), ]


# Descriptive statistics for CPS_avg, Percentage, and Count grouped by Year
print(describeBy(merged_data_cleaned[, c("CPS_avg", "Percentage", "Count")], group = merged_data_cleaned$Year))
plot_trends(merged_data_cleaned, "trends_filtered.pdf")

sensitivity <- compare_samples(observed, merged_data, merged_data_cleaned)
write.csv(sensitivity, result_path("sensitivity.csv"), row.names = FALSE)
print(sensitivity)

# Compute correlation and regression
cor_value <- cor(merged_data$CPS_avg, merged_data$Percentage, method = "pearson")
cat("Pearson correlation, all matched observations:", cor_value, "\n")

model <- lm(CPS_avg ~ Percentage, data=merged_data)
print(summary(model))

# Compute correlation
cor_value <- cor(merged_data_cleaned$CPS_avg, merged_data_cleaned$Percentage, method = "pearson")
cat("Pearson correlation after IQR filtering:", cor_value, "\n")

#-------------------------------------------------------------------------------
plot_cps_distribution <- ggplot(merged_data_cleaned, aes(x=CPS_avg)) +
  geom_histogram(binwidth=0.5, fill="blue", alpha=0.7) +
  labs(title='Distribution of Cognitive Performance Scores', x='Cognitive Performance Score', y='Frequency')
ggsave(result_path("cps_distribution.pdf"), plot_cps_distribution, width = 9, height = 6)

# 6. DATA ANALYSIS ----
# Trend analysis over years
cps_trend <- merged_data_cleaned %>%
  group_by(Year) %>%
  summarise(Avg_CPS = mean(CPS_avg))
print(cps_trend)

# Examining how cognitive scores have evolved over the years.
plot_cps_trend <- ggplot(cps_trend, aes(x=as.factor(Year), y=Avg_CPS)) +
  geom_bar(stat="identity", fill="steelblue") +
  labs(title='Average Cognitive Performance by Year', x='Year', y='Average CPS') +
  expand_limits(y = 0)
ggsave(result_path("annual_cps.pdf"), plot_cps_trend, width = 9, height = 6)


# Analyzing the relationship between cognitive scores and the percentage of people living at home.
plot_cps_vs_percentage <- ggplot(merged_data_cleaned, aes(x=Percentage, y=CPS_avg, color=as.factor(Year))) +
  geom_point() +
  geom_smooth(method = "lm", se=FALSE, color="black") +
  labs(title='Cognitive Performance vs. Percentage Living at Home', x='Percentage Living at Home', y='Cognitive Performance Score')
ggsave(result_path("relationship_by_year.pdf"), plot_cps_vs_percentage, width = 9, height = 6)


# 7. ADDITIONAL ANALYSES ----
# Adjusting for 5 categories
my_data <- merged_data_cleaned %>%
  filter(!is.na(Count)) %>%
  mutate(category = cut(Count,
                        breaks = quantile(Count, probs = seq(0, 1, by = 0.2)),
                        labels = c("A", "B", "C", "D", "E"),
                        include.lowest = TRUE))

# Modify label_data to include short descriptions
label_data <- my_data %>%
  group_by(category) %>%
  summarise(min_count = min(Count), max_count = max(Count), .groups = 'drop') %>%
  mutate(label = paste0("Category ", category, ": [", round(min_count, 1), "-", round(max_count, 1), "]"))

# Adjusting the color mapping for 5 categories
color_mapping <- c(A = "#36558F", B = "#00816C", C = "#B95215", D = "#8E477D", E = "#675D12")

# Plot
plot <- ggplot(my_data, aes(x = Percentage, y = CPS_avg, color = category)) +
  geom_point() +
  geom_smooth(method = "lm", se = FALSE) +
  labs(title = "Cognitive performance and living at home",
       x = "Residents aged 75+ living at home (%)", y = "Mean CPS score") +
  scale_color_manual(name = "Number living at home (75+)",
                     values = color_mapping,
                     labels = as.character(label_data$label),
                     breaks = c("A", "B", "C", "D", "E"))
ggsave(result_path("relationship_by_group.pdf"), plot, width = 9, height = 6)
