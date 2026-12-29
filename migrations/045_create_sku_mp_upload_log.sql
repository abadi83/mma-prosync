-- Migration: 045_create_sku_mp_upload_log.sql
-- Riwayat upload produk marketplace per toko.
-- Satu baris = satu kali upload file, menyimpan ringkasan hasil.
-- Dipakai untuk memantau toko mana saja yang sudah di-upload dan kapan terakhir.

CREATE TABLE IF NOT EXISTS sku_mp_upload_log (
  id                   UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  toko_id              UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  toko_mp_id           UUID REFERENCES marketplace_toko(id) ON DELETE SET NULL,
  marketplace          VARCHAR(100) NOT NULL DEFAULT '',
  toko_nama            VARCHAR(255) NOT NULL DEFAULT '',
  nama_file            VARCHAR(255) DEFAULT '',

  -- ringkasan hasil
  total_baris          INTEGER NOT NULL DEFAULT 0,
  cocok                INTEGER NOT NULL DEFAULT 0,
  tersimpan            INTEGER NOT NULL DEFAULT 0,
  tidak_cocok          INTEGER NOT NULL DEFAULT 0,
  tersimpan_tidak_cocok INTEGER NOT NULL DEFAULT 0,
  dilewati             INTEGER NOT NULL DEFAULT 0,
  gagal                INTEGER NOT NULL DEFAULT 0,
  via_induk            INTEGER NOT NULL DEFAULT 0,
  dilewati_varian      INTEGER NOT NULL DEFAULT 0,
  rugi                 INTEGER NOT NULL DEFAULT 0,
  tanpa_hpp            INTEGER NOT NULL DEFAULT 0,
  baris_header         INTEGER,

  -- konteks setelan saat upload
  fee_persen           NUMERIC(6,2) DEFAULT 0,
  fee_nominal          NUMERIC(14,2) DEFAULT 0,
  pajak_persen         NUMERIC(6,2) DEFAULT 0,
  operasional_persen   NUMERIC(6,2) DEFAULT 0,
  target_margin        NUMERIC(6,2) DEFAULT 0,

  oleh                 VARCHAR(255) DEFAULT '',
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sku_mp_upload_log_toko
  ON sku_mp_upload_log (toko_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_sku_mp_upload_log_mp
  ON sku_mp_upload_log (toko_mp_id, created_at DESC);

COMMENT ON TABLE sku_mp_upload_log IS
  'Riwayat upload produk marketplace per toko: kapan, file apa, dan ringkasan hasil pencocokan.';
