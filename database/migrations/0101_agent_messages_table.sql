CREATE TABLE IF NOT EXISTS tender.agent_messages (
  id bigserial PRIMARY KEY,
  session_id uuid NOT NULL,
  role text NOT NULL,
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
