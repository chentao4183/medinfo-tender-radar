-- split from 0084 (online migration: one statement per file)
CREATE TABLE IF NOT EXISTS tender.company_aliases (
  alias      text PRIMARY KEY,
  company_id bigint NOT NULL REFERENCES tender.companies(id)
);
