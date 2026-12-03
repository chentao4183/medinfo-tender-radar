-- split from 0084 (online migration: one statement per file)
CREATE TABLE IF NOT EXISTS tender.source_watermarks (
  query_key     text PRIMARY KEY,
  scanned_until date,
  last_run_at   timestamptz,
  last_status   text,
  last_error    text
);
