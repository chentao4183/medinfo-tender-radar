-- split from 0084 (online migration: one statement per file)
CREATE INDEX CONCURRENTLY IF NOT EXISTS lot_awards_supplier_idx ON tender.lot_awards (supplier_raw);
