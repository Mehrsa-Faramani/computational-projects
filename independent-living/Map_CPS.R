# Called from THL_main.R after cleaning the municipal observations.
# Compute the average CPS_avg for each municipality
average_cps <- rai_cps %>%
  group_by(Municipality) %>%
  summarise(CPS_avg = mean(CPS_avg, na.rm = TRUE), .groups = 'drop')

# Merge datasets
final_merged_data <- left_join(boundaries, average_cps, by = c("nimi" = "Municipality"))

# Convert the 'geom' column from text to a spatial object
final_merged_data$geom <- st_as_sfc(final_merged_data$geom)

# Convert the dataframe to a simple feature object
finland_map <- st_as_sf(final_merged_data)

# Plot the map using ggplot2, coloring based on CPS_avg
plot <- ggplot(data = finland_map) +
  geom_sf(aes(fill = CPS_avg)) +
  scale_fill_viridis_c(na.value = "grey50", guide = "colorbar", name = "Average CPS") +
  labs(title = "Cognitive performance", subtitle = "Mean across 2017-2019") +
  theme_void()
ggsave(result_path("Map_CPS.pdf"), plot, width = 7, height = 8)
