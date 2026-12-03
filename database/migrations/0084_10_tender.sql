-- split from 0084 (online migration: one statement per file)
CREATE TABLE IF NOT EXISTS tender.lot_awards (
  id             bigserial PRIMARY KEY,
  project_id     text NOT NULL REFERENCES tender.projects(id),
  event_id       bigint REFERENCES tender.events(id),  -- 证据事件(该项目最新结果公告)
  lot_no         text,
  supplier_raw   text NOT NULL,
  company_id     bigint,
  supplier_role  text,                           -- 正式中标/成交|单一来源拟定|unknown
  amount_wan     numeric(14,2),
  amount_basis   text,                           -- formal_result|proposed
  counts_as_award boolean NOT NULL DEFAULT true, -- 拟定/假阳性不计业绩
  verify_status  text NOT NULL DEFAULT 'unverified',
  remarks        text
);
