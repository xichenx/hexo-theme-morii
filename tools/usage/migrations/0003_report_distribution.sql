ALTER TABLE sites ADD COLUMN report_country TEXT
  CHECK (report_country IS NULL OR (report_country GLOB '[A-Z][A-Z]' AND report_country <> 'XX'));
ALTER TABLE sites ADD COLUMN report_source TEXT
  CHECK (report_source IS NULL OR report_source IN ('ci', 'direct'));
