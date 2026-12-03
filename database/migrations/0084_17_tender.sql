-- split from 0084 (online migration: one statement per file)
CREATE TABLE IF NOT EXISTS tender.reminders (
  id          bigserial PRIMARY KEY,
  project_id  text,
  dedupe_key  text UNIQUE,
  kind        text,                              -- new_opportunity|watch_change|daily_digest
  channel     text DEFAULT 'feishu',
  status      text NOT NULL,                     -- sent|failed|read|acked
  sent_at     timestamptz,
  error       text
);
