# Called from THL_main.R after cleaning the municipal observations.
# Compute the average Percentage for each municipality
average_percentage <- sotkanet %>%
  group_by(Municipality) %>%
  summarise(Percentage = mean(Percentage, na.rm = TRUE)) %>%
  ungroup()

# Merge datasets based on municipality names
final_merged_data <- left_join(boundaries, average_percentage, by = c("nimi" = "Municipality"))

# Convert the 'geom' column from text to a spatial object
final_merged_data$geom <- st_as_sfc(final_merged_data$geom)

# Convert the dataframe to a simple feature object
finland_map <- st_as_sf(final_merged_data)

# Plot the map using ggplot2, coloring based on Percentage
plot <- ggplot(data = finland_map) +
  geom_sf(aes(fill = Percentage)) +
  scale_fill_viridis_c(na.value = "grey50", guide = "colorbar", name = "Average Percentage Living at Home") +
  labs(title = "Living at home at age 75 or older", subtitle = "Mean across 2017-2019") +
  theme_void()
ggsave(result_path("Map_Living_at_Home.pdf"), plot, width = 7, height = 8)
