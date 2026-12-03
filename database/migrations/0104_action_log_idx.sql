-- T5 处置闭环 (roadmap v2.0)
CREATE INDEX CONCURRENTLY IF NOT EXISTS action_log_project_idx ON tender.action_log (project_id, id);
