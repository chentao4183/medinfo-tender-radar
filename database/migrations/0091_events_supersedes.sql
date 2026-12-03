-- events supersedes (roadmap T1; online migration: one statement per file)
ALTER TABLE tender.events ADD COLUMN IF NOT EXISTS supersedes text;
