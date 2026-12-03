-- outbox dedupe idx (roadmap T1; online migration: one statement per file)
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS outbox_dedupe_idx ON tender.notification_outbox (dedupe_key);
