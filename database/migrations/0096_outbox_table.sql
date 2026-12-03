-- outbox table (roadmap T1; online migration: one statement per file)
CREATE TABLE IF NOT EXISTS tender.notification_outbox (
  id bigserial PRIMARY KEY,
  dedupe_key text NOT NULL,
  project_id text,
  event_type text,
  version int NOT NULL DEFAULT 1,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  attempts int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);
