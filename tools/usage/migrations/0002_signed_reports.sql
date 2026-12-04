ALTER TABLE sites ADD COLUMN signed_report INTEGER NOT NULL DEFAULT 1 CHECK (signed_report IN (0, 1));
