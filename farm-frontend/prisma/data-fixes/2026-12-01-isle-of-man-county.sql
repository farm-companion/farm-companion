-- Give the Isle of Man's farms a county, so they are reachable at all.
--
-- Why: 7 active farms sit on the Isle of Man and carried county = NULL, so they
-- appeared on no county page, in no county listing and in no /find page. They
-- were the last of the 23 county-less rows; the other 16 were withdrawn on
-- 2026-12-01 because they are in France and the Republic of Ireland (see
-- src/scripts/suspend-non-uk-farms.ts). Abu Aaliyah chose to keep these 7.
--
-- The island is NOT part of the United Kingdom. It is a Crown Dependency with
-- its own IM postcodes, served by Royal Mail, and UK directories commonly list
-- it. src/data/uk-counties.ts therefore carries it as nation 'Crown Dependency'
-- and `isUkCounty` excludes it from every count of counties, so /counties still
-- says "N counties across the UK, plus the Isle of Man" rather than counting
-- the island as a county.
--
-- Identified by evidence, not by guesswork: IM postcodes, or coordinates inside
-- the island's bounding box. Both rules and the 7 rows are in
-- src/scripts/suspend-non-uk-farms.test.ts.
--
-- Reversal is exact and total, so no backup file is needed: after this, 'Isle of
-- Man' is the county of exactly these rows and of nothing else.
--
--   UPDATE farms SET county = NULL WHERE county = 'Isle of Man';
--
-- Expected: 7 rows updated. Run the SELECT first and stop if it is not 7.

-- Check before writing.
SELECT COUNT(*) AS should_be_7
FROM farms
WHERE status = 'active'
  AND county IS NULL
  AND (
    postcode ILIKE 'IM%'
    OR (latitude > 54.0 AND latitude < 54.45 AND longitude > -4.85 AND longitude < -4.28)
  );

UPDATE farms
SET county = 'Isle of Man'
WHERE status = 'active'
  AND county IS NULL
  AND (
    postcode ILIKE 'IM%'
    OR (latitude > 54.0 AND latitude < 54.45 AND longitude > -4.85 AND longitude < -4.28)
  );
