source("schedule.R")
visits <- read_visits("example.csv")
plan <- schedule(visits, c(4,4,4))
stopifnot(identical(sort(plan$id), sort(visits$id)), all(table(plan$day) == 4),
          all(substr(plan$id,1,1) == substr(plan$anchor,1,1)),
          identical(plan, schedule(visits, c(4,4,4))),
          shared(c("a","a","b"), c("a","b","b")) == 2L)
reject <- function(expr) stopifnot(inherits(try(expr, silent = TRUE), "try-error"))
reject(schedule(visits, c(4,4,3)))
reject(schedule(visits, c(4.5, 5, 4)))
reject(schedule(rbind(visits, visits[1, ]), c(5,5,5)))
reject(schedule(transform(visits, segments = ""), 12))
reject(schedule(transform(visits, x = Inf), 12))
stopifnot(schedule(visits[1, ], 1)$day == 1)
line <- transform(visits, x = 1:12, y = 0, priority = 0)
stopifnot(identical(choose_anchors(as.matrix(line[c("x","y")]),1:12,3), c(12L,1L,6L)))
for (p in c(0,1)) for (capacity in list(c(5,3,4),c(1,1,10),c(6,7),rep(1,12))) {
  plan <- schedule(transform(line, priority = p), capacity)
  stopifnot(all(tabulate(plan$day, length(capacity)) <= capacity), !anyDuplicated(plan$id))
}
cat("Scheduling checks passed.\n")
