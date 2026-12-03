-- split from 0084 (online migration: one statement per file)
CREATE INDEX CONCURRENTLY IF NOT EXISTS events_type_idx     ON tender.events (event_type);
