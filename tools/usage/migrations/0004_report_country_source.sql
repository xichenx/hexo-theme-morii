ALTER TABLE sites ADD COLUMN preferred_report_country TEXT
  CHECK (preferred_report_country IS NULL OR (
    preferred_report_country GLOB '[A-Z][A-Z]' AND preferred_report_country NOT IN ('XX', 'ZZ')
  ));
ALTER TABLE sites ADD COLUMN preferred_report_country_source TEXT
  CHECK (preferred_report_country_source IS NULL OR preferred_report_country_source IN ('ci', 'direct'));

UPDATE sites SET preferred_report_country = report_country, preferred_report_country_source = report_source
WHERE report_country IS NOT NULL AND report_country NOT IN ('XX', 'ZZ');
