-- import items batch idx (roadmap T1; online migration: one statement per file)
CREATE INDEX CONCURRENTLY IF NOT EXISTS import_items_batch_idx ON tender.import_items (batch_id);
