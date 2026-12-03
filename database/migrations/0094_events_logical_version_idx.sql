-- events logical version idx (roadmap T1; online migration: one statement per file)
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS events_logical_current_idx ON tender.events (logical_event_id, version);
