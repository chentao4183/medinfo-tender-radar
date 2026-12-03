-- split from 0084 (online migration: one statement per file)
CREATE TABLE IF NOT EXISTS tender.import_batches (
  id                bigserial PRIMARY KEY,
  source            text,                        -- ledger_import|local_collector
  started_at        timestamptz,
  finished_at       timestamptz,
  projects_upserted int,
  events_upserted   int,
  events_skipped    int,
  errors            int,
  log               jsonb
);
