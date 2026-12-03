-- split from 0084 (online migration: one statement per file)
CREATE INDEX CONCURRENTLY IF NOT EXISTS events_project_idx  ON tender.events (project_id);
