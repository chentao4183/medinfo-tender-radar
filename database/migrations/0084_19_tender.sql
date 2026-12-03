-- split from 0084 (online migration: one statement per file)
CREATE TABLE IF NOT EXISTS tender.merge_audit (
  id          bigserial PRIMARY KEY,
  action      text,                              -- merge|split
  survivor_id text,
  merged_id   text,
  basis       text,
  created_by  text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  reverted_at timestamptz
);
