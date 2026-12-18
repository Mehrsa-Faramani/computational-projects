# This example uses invented names, observations and square boundaries.
# It exercises the analysis without the original municipal datasets.
set.seed(1570)
n <- 25L
towns <- sprintf("Example %02d", seq_len(n))
key <- expand.grid(Year = 2017:2019, Municipality = towns, stringsAsFactors = FALSE)
rai_cps <- transform(key, CPS_avg = round(rnorm(nrow(key), 3.2, 0.4), 2))
sotkanet <- transform(key, Description = "Synthetic example", File_ID = 1570L,
                      Municipality_Code = match(Municipality, towns),
                      Gender_Info = "combined", Percentage = round(runif(nrow(key), 84, 98), 1),
                      Count = sample(100:9000, nrow(key)))
rai_cps$CPS_avg[5] <- NA_real_
sotkanet$Percentage[9] <- NA_real_
sotkanet$Count[17] <- NA_integer_
square <- function(i) {
  x <- i %% 5
  y <- i %/% 5
  sprintf("POLYGON ((%d %d, %d %d, %d %d, %d %d, %d %d))",
          x, y, x + 1, y, x + 1, y + 1, x, y + 1, x, y)
}
boundaries <- data.frame(nimi = towns, geom = vapply(0:(n - 1), square, character(1)))
