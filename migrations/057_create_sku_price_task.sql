-- Migration: 057_create_sku_price_task.sql
-- Task Perubahan Harga Jual berbasis DATABASE (mengganti localStorage lama).
--
-- Sumber kebenaran = sku_toko_listing (harga per SKU per toko marketplace).
-- Task muncul ketika harga MP (harga_real/manual) berbeda dari harga rekomendasi
-- sistem (harga_sistem). Bila sudah sama → sinkron = TRUE.

-- 1. Kolom harga_sistem & sinkron di sku_toko_listing.
ALTER TABLE sku_toko_listing ADD COLUMN IF NOT EXISTS harga_sistem NUMERIC(14,2);
ALTER TABLE sku_toko_listing ADD COLUMN IF NOT EXISTS sinkron BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN sku_toko_listing.harga_sistem IS
  'Harga rekomendasi sistem (hasil auto-tayang/rekomendasi) untuk SKU di toko ini.';
COMMENT ON COLUMN sku_toko_listing.sinkron IS
  'TRUE bila harga MP sudah sama dengan harga_sistem (sudah diperbarui).';

CREATE INDEX IF NOT EXISTS idx_sku_toko_listing_sinkron
  ON sku_toko_listing (toko_id, sinkron);

-- 2. Tabel task perubahan harga (pengganti localStorage mma_price_tasks).
CREATE TABLE IF NOT EXISTS sku_price_task (
  id                 UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  toko_id            UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  listing_id         UUID REFERENCES sku_toko_listing(id) ON DELETE SET NULL,
  sku_id             UUID REFERENCES sku_master(id) ON DELETE CASCADE,
  sku                VARCHAR(255) NOT NULL,
  nama_produk        VARCHAR(255),
  toko_mp_id         UUID REFERENCES marketplace_toko(id) ON DELETE SET NULL,
  marketplace        VARCHAR(100),
  toko_nama          VARCHAR(255),
  harga_mp           NUMERIC(14,2) DEFAULT 0,      -- harga MP saat ini
  harga_sistem       NUMERIC(14,2) DEFAULT 0,      -- harga rekomendasi sistem
  harga_rekomendasi  NUMERIC(14,2) DEFAULT 0,      -- harga rekomendasi (untuk task)
  status             VARCHAR(20) NOT NULL DEFAULT 'todo'
                     CHECK (status IN ('todo', 'doing', 'done', 'skipped')),
  assigned_to        VARCHAR(255),
  assigned_id        UUID,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at         TIMESTAMPTZ,
  completed_at       TIMESTAMPTZ,
  completed_by       VARCHAR(255),
  completed_by_id    UUID,
  harga_final        NUMERIC(14,2),                -- harga yang benar-benar dipakai user
  sinkron            BOOLEAN NOT NULL DEFAULT FALSE, -- TRUE bila harga_final == harga_sistem
  catatan            TEXT,
  bukti_url          TEXT,
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sku_price_task_toko_status ON sku_price_task(toko_id, status);
CREATE INDEX IF NOT EXISTS idx_sku_price_task_sku ON sku_price_task(toko_id, sku);
CREATE INDEX IF NOT EXISTS idx_sku_price_task_listing ON sku_price_task(listing_id);

-- 3. Riwayat perubahan harga (pengganti localStorage mma_price_history).
CREATE TABLE IF NOT EXISTS sku_price_history (
  id                 UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  toko_id            UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sku_id             UUID REFERENCES sku_master(id) ON DELETE CASCADE,
  sku                VARCHAR(255) NOT NULL,
  nama_produk        VARCHAR(255),
  toko_mp_id         UUID REFERENCES marketplace_toko(id) ON DELETE SET NULL,
  marketplace        VARCHAR(100),
  toko_nama          VARCHAR(255),
  harga_lama         NUMERIC(14,2) DEFAULT 0,
  harga_baru         NUMERIC(14,2) DEFAULT 0,
  harga_beli_saat    NUMERIC(14,2) DEFAULT 0,
  diubah_oleh        VARCHAR(255),
  diubah_oleh_id     UUID,
  tanggal            DATE NOT NULL DEFAULT CURRENT_DATE,
  sumber             VARCHAR(20) NOT NULL DEFAULT 'task', -- 'task' | 'manual'
  task_id            UUID REFERENCES sku_price_task(id) ON DELETE SET NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sku_price_history_toko_time ON sku_price_history(toko_id, created_at DESC);
