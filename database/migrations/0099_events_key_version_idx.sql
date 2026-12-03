CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS events_key_version_idx ON tender.events (event_key, version);
