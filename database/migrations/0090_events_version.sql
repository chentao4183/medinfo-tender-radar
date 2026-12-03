-- events version (roadmap T1; online migration: one statement per file)
ALTER TABLE tender.events ADD COLUMN IF NOT EXISTS version int NOT NULL DEFAULT 1;
