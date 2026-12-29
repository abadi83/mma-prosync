-- Migration: 038_add_app_update_history_source_key.sql
-- Simpan kunci sumber entri changelog otomatis yang berasal dari file Markdown
-- (CHANGELOG.md / docs/*.md) supaya sinkronisasi ulang tidak membuat duplikat.
-- Berbeda dari commit_hash (khusus entri dari git log).

ALTER TABLE app_update_history ADD COLUMN IF NOT EXISTS source_key VARCHAR(160);

CREATE UNIQUE INDEX IF NOT EXISTS idx_app_update_history_source_key
  ON app_update_history (source_key)
  WHERE source_key IS NOT NULL;
