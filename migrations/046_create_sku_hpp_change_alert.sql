-- Migration: 046_create_sku_hpp_change_alert.sql
-- Catatan perubahan HPP (harga_beli_baru) pada Master SKU.
-- Tujuan: saat pembelian mengubah modal, SKU yang terdampak ditandai agar
-- harga jual / harga tayang MP bisa ditinjau kembali (laba bersih ikut berubah).
--
-- Alur: updateSku mendeteksi harga_beli_baru berubah -> catat baris di sini.
-- Selesai ditinjau -> tandai selesai (atau harga jual sudah diperbarui).

CREATE TABLE IF NOT EXISTS sku_hpp_change_alert (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  toko_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sku_id         UUID NOT NULL REFERENCES sku_master(id) ON DELETE CASCADE,
  sku            VARCHAR(255) NOT NULL,
  nama           VARCHAR(255) DEFAULT '',
  hpp_lama       NUMERIC(14,2) NOT NULL DEFAULT 0,
  hpp_baru       NUMERIC(14,2) NOT NULL DEFAULT 0,
  selisih        NUMERIC(14,2) NOT NULL DEFAULT 0,
  persen         NUMERIC(8,2)  NOT NULL DEFAULT 0,
  arah           VARCHAR(10)   NOT NULL DEFAULT 'naik',   -- naik | turun
  harga_jual_saat  NUMERIC(14,2) DEFAULT 0,
  sumber         VARCHAR(30)   NOT NULL DEFAULT 'pembelian',
  selesai        BOOLEAN NOT NULL DEFAULT FALSE,
  selesai_pada   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hpp_alert_toko
  ON sku_hpp_change_alert (toko_id, selesai, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_hpp_alert_sku
  ON sku_hpp_change_alert (sku_id, created_at DESC);

COMMENT ON TABLE sku_hpp_change_alert IS
  'Perubahan HPP Master SKU (mis. dari pembelian). Ditandai agar harga jual & laba MP ditinjau ulang.';
