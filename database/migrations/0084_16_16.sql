-- split from 0084 (online migration: one statement per file)
CREATE INDEX CONCURRENTLY IF NOT EXISTS dispositions_state_idx ON tender.dispositions (user_state);
