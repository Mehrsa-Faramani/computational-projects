# Field service scheduling. Adaptation of the dispersion and overlap rules
# in Mehrsa Faramani's priority_5.R. Only base R is required.
# x and y are planar coordinates relative to the depot, in common units.

read_visits <- function(file) {
  visits <- read.csv(file, colClasses = "character", check.names = FALSE)
  required <- c("id", "x", "y", "priority", "segments")
  if (!all(required %in% names(visits))) stop("Expected id,x,y,priority,segments")
  visits <- visits[required]
  visits$x <- as.numeric(visits$x)
  visits$y <- as.numeric(visits$y)
  visits
}

# One representative journey per working day. With only two points
# every covariance determinant is zero, so separate those points first.
choose_anchors <- function(xy, candidates, n) {
  chosen <- integer()
  for (i in seq_len(n)) {
    score <- vapply(candidates, function(j) {
      if (!length(chosen)) return(sum(abs(xy[j, ]))^2)
      group <- xy[c(chosen, j), , drop = FALSE]
      if (nrow(group) == 2L) return(sum((group[1, ] - group[2, ])^2))
      max(0, det(cov(group)))
    }, numeric(1))
    ties <- candidates[score == max(score)]
    if (length(chosen) && length(ties) > 1L) {
      nearest <- vapply(ties, function(j) {
        min(rowSums(sweep(xy[chosen, , drop = FALSE], 2, xy[j, ])^2))
      }, numeric(1))
      ties <- ties[which.max(nearest)]
    }
    chosen <- c(chosen, ties[1])
    candidates <- setdiff(candidates, ties[1])
  }
  chosen
}

# Each directed segment counts at most once in a journey.
shared <- function(a, b) length(intersect(a, b))

schedule <- function(visits, capacity) {
  if (!nrow(visits) || anyNA(visits) || anyDuplicated(visits$id) ||
      any(!nzchar(trimws(visits$id))) || !all(visits$priority %in% c(0, 1)))
    stop("Supply unique task IDs, complete values and priorities 0 or 1")
  if (!length(capacity) || any(!is.finite(capacity)) ||
      any(capacity < 1 | capacity != floor(capacity)) ||
      sum(capacity) < nrow(visits) || length(capacity) > nrow(visits))
    stop("Use positive integer capacities with at least one place per visit and one visit per day")
  xy <- as.matrix(visits[c("x", "y")])
  if (!all(is.finite(xy))) stop("Invalid coordinates")
  paths <- lapply(strsplit(visits$segments, "|", fixed = TRUE), function(x) {
    x <- unique(trimws(x))
    if (!length(x) || any(!nzchar(x))) stop("Invalid path")
    x
  })
  days <- seq_along(capacity)
  priority <- which(visits$priority == 1)
  pool <- if (length(priority) >= length(days)) priority else seq_len(nrow(visits))
  anchors <- choose_anchors(xy, pool, length(days))
  day <- integer(nrow(visits))
  day[anchors] <- days
  left <- capacity - 1
  for (i in setdiff(priority, anchors)) {
    open <- which(left > 0)
    scores <- vapply(anchors[open], function(a) {
      shared(paths[[i]], paths[[a]]) / length(paths[[a]])^(1/16)
    }, numeric(1))
    d <- open[which.max(scores)]
    day[i] <- d
    left[d] <- left[d] - 1
  }
  remaining <- which(day == 0)
  for (d in days) {
    a <- anchors[d]
    while (left[d] > 0 && length(remaining)) {
      scores <- vapply(remaining, function(j) {
        (1 + shared(paths[[a]], paths[[j]])) / length(paths[[j]])^(1/8)
      }, numeric(1))
      i <- remaining[which.max(scores)]
      day[i] <- d
      left[d] <- left[d] - 1
      remaining <- setdiff(remaining, i)
    }
  }
  stopifnot(all(day > 0), all(tabulate(day, nbins = length(days)) <= capacity))
  result <- data.frame(id = visits$id, day = day, anchor = visits$id[anchors[day]],
                       shared_segments = vapply(seq_along(day), function(i) {
                         shared(paths[[i]], paths[[anchors[day[i]]]])
                       }, integer(1)))
  result[order(day, result$id), ]
}

if (sys.nframe() == 0L) {
  args <- commandArgs(trailingOnly = TRUE)
  if (length(args) && length(args) != 3L)
    stop("Usage: Rscript schedule.R input.csv 4,4,4 output.csv")
  if (!length(args)) args <- c("example.csv", "4,4,4", "schedule.csv")
  caps <- as.numeric(strsplit(args[2], ",", fixed = TRUE)[[1]])
  result <- schedule(read_visits(args[1]), caps)
  if (file.exists(args[3])) stop("Choose a new output file")
  write.csv(result, args[3], row.names = FALSE)
  print(result, row.names = FALSE)
}
