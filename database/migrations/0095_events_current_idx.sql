-- events current idx (roadmap T1; online migration: one statement per file)
CREATE INDEX CONCURRENTLY IF NOT EXISTS events_current_idx ON tender.events (project_id) WHERE current;
