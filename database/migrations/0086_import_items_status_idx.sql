-- import items status idx (roadmap T1; online migration: one statement per file)
CREATE INDEX CONCURRENTLY IF NOT EXISTS import_items_status_idx ON tender.import_items (status, updated_at);
