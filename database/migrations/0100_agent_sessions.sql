-- agent chat sessions (roadmap: 平台内置 agent v1)
CREATE TABLE IF NOT EXISTS tender.agent_sessions (
  id uuid PRIMARY KEY,
  channel text NOT NULL DEFAULT 'web',
  created_at timestamptz NOT NULL DEFAULT now(),
  last_at timestamptz NOT NULL DEFAULT now()
);
