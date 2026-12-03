-- import items table (roadmap T1; online migration: one statement per file)
CREATE TABLE IF NOT EXISTS tender.import_items (
  id bigserial PRIMARY KEY,
  batch_id uuid NOT NULL DEFAULT gen_random_uuid(),
  event_key text NOT NULL,
  source text NOT NULL DEFAULT '外部导入',
  title text NOT NULL,
  announced_on date,
  url text,
  content_text text,
  content_hash text NOT NULL,
  status text NOT NULL DEFAULT 'received',
  extracted jsonb,
  error_code text,
  attempts int NOT NULL DEFAULT 0,
  lease_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
