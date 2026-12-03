CREATE INDEX CONCURRENTLY IF NOT EXISTS agent_messages_session_idx ON tender.agent_messages (session_id, id);
