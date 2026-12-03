-- 商机截止时间（方案 docs/商机截止时间方案_20261107.md）：台账 Sheet3 第 34-36 列经
-- tender_import_ledger.py 归一为 jsonb upsert。结构：
-- {"status":"effective|terminated","reg":{on|at,precision,source_event_key},"bid":{...}}
ALTER TABLE tender.projects ADD COLUMN IF NOT EXISTS deadline jsonb;
