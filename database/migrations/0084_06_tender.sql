-- split from 0084 (online migration: one statement per file)
CREATE TABLE IF NOT EXISTS tender.events (
  id             bigserial PRIMARY KEY,
  project_id     text NOT NULL REFERENCES tender.projects(id),
  seq_in_project int  NOT NULL,
  event_type     text NOT NULL,                  -- 意向/需求公告|采购公告|更正公告|中标（成交）公告|合同公告|废标/终止公告|候选结果公示|其他公告
  raw_stage      text,
  announced_on   date,
  title          text NOT NULL,
  amount_wan     numeric(14,2),
  announcement_id text,
  url            text,
  source         text,
  change_kind    text,
  round_tag      text,
  lot_tag        text,
  event_key      text NOT NULL UNIQUE,           -- 来源站:{id}
  cand_group     text,
  relation_verdict text,
  fetched_at     timestamptz,
  content_hash   text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, seq_in_project)
);
