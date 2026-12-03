-- split from 0084 (online migration: one statement per file)
CREATE INDEX CONCURRENTLY IF NOT EXISTS projects_round_idx   ON tender.projects (current_round);
