-- events current (roadmap T1; online migration: one statement per file)
ALTER TABLE tender.events ADD COLUMN IF NOT EXISTS current boolean NOT NULL DEFAULT true;
