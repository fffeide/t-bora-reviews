-- Track soft-deletion time for the promised 30-day cartel trash retention.
ALTER TABLE cartels ADD COLUMN deleted_at TEXT;
