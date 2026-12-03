-- import items event key idx (roadmap T1; online migration: one statement per file)
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS import_items_event_key_idx ON tender.import_items (event_key);
