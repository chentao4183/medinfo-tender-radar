-- split from 0084 (online migration: one statement per file)
CREATE TABLE IF NOT EXISTS tender.companies (
  id            bigserial PRIMARY KEY,
  name          text NOT NULL,
  region        text,
  biz_forms     text[],
  external_refs jsonb,
  verify_status text DEFAULT 'unverified'
);
