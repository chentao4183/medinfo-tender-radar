-- split from 0084 (online migration: one statement per file)
CREATE TABLE IF NOT EXISTS tender.projects (
  id               text PRIMARY KEY,             -- 内部项目ID(P0xxx),冻结不复用
  orig_ref         text,
  ref_normalized   text,
  name             text NOT NULL,
  buyer            text,
  region           text,
  purchase_mode    text,
  lot_tag          text,
  stage            text NOT NULL,                -- 意向/需求已公告|采购已公告|结果已公告|核心节点待核验
  round_status     text,                         -- 结果已出|进行中|终止|待核验
  current_round    text,                         -- R1..R4
  intent_date      date,
  announce_date    date,
  result_date      date,
  change_count     int,
  duration_days    int,
  budget_wan       numeric(14,2),
  award_amount_wan numeric(14,2),
  award_ratio      numeric(8,4),
  agency           text,
  latest_url       text,
  data_year        text,
  lot_type         text,                         -- 追溯系统|设备含追溯|维保/升级
  include_flag     text,                         -- 纳入状态(默认"纳入")
  verify_status    text NOT NULL DEFAULT 'unverified',
  verify_note      text,
  next_review_on   date,
  remarks          text,
  priority         text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
