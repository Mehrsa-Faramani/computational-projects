# The two data frames come from the cleaning steps in THL_main.R.
join_in_sqlite <- function(rai_cps, sotkanet) {
  con <- DBI::dbConnect(RSQLite::SQLite(), ":memory:")
  on.exit(DBI::dbDisconnect(con))

  DBI::dbWriteTable(con, "rai_cps", as.data.frame(rai_cps))
  DBI::dbWriteTable(con, "sotkanet", as.data.frame(sotkanet))
  DBI::dbExecute(con, "CREATE UNIQUE INDEX cps_key ON rai_cps (Municipality, Year)")
  DBI::dbExecute(con, "CREATE UNIQUE INDEX home_key ON sotkanet (Municipality, Year)")

  # Each of the three SELECT statements ends with a semicolon on its last line.
  lines <- readLines("CognitivePerformanceAnalysis.sql")
  ends <- grep(";[[:space:]]*$", lines)
  stopifnot(length(ends) == 3)
  starts <- c(1L, head(ends, -1) + 1L)
  queries <- Map(function(i, j) paste(lines[i:j], collapse = "\n"), starts, ends)
  tables <- lapply(queries, function(query) DBI::dbGetQuery(con, query))
  write.csv(tables[[1]], result_path("cps_by_municipality.csv"), row.names = FALSE)
  write.csv(tables[[3]], result_path("cps_by_municipality_year.csv"), row.names = FALSE)
  tables[[2]]
}
