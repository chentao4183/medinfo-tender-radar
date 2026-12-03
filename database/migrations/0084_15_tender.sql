-- split from 0084 (online migration: one statement per file)
CREATE TABLE IF NOT EXISTS tender.dispositions (
  project_id  text PRIMARY KEY REFERENCES tender.projects(id),
  user_state  text NOT NULL DEFAULT 'pending',   -- pending|following|acted|awaiting|pass|closed
  action      text,
  action_on   date,
  note        text,
  followed_at timestamptz,
  closed_at   timestamptz,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
