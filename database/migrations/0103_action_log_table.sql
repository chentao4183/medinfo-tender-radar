-- T5 处置闭环 (roadmap v2.0)
CREATE TABLE IF NOT EXISTS tender.action_log (
  id bigserial PRIMARY KEY,
  project_id text NOT NULL,
  action text NOT NULL,
  action_on date,
  note text,
  created_by text NOT NULL DEFAULT 'web',
  created_at timestamptz NOT NULL DEFAULT now()
);
