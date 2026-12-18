-- Tables rai_cps and sotkanet are populated by sql.R after imputation.
-- Each table contains at most one observation per municipality and year.

-- Mean CPS by municipality over the available years.
SELECT Municipality, AVG(CPS_avg) AS Mean_CPS
FROM rai_cps
GROUP BY Municipality
ORDER BY Municipality;

-- For the scatter plots, pair indicators from the same place and year.
SELECT a.Municipality, b.Municipality_Code, a.Year, a.CPS_avg, b.Percentage, b.Count
FROM rai_cps AS a
JOIN sotkanet AS b
  ON a.Municipality = b.Municipality AND a.Year = b.Year
WHERE b.Gender_Info = 'combined' AND b.File_ID = 1570
ORDER BY a.Municipality, a.Year;

-- CPS summaries for each municipality and year.
SELECT Municipality, Year, AVG(CPS_avg) AS Mean_CPS
FROM rai_cps
GROUP BY Municipality, Year
ORDER BY Municipality, Year;
