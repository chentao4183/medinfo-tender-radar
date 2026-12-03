-- revision chain supersedes the global event_key unique constraint
ALTER TABLE tender.events DROP CONSTRAINT IF EXISTS events_event_key_key;
