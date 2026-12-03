-- T5 处置闭环 (roadmap v2.0)
ALTER TABLE tender.dispositions ADD COLUMN IF NOT EXISTS next_action text;
