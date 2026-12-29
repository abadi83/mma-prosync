-- Migration: 044_create_sku_mp_tidak_cocok.sql
-- Menyimpan SKU marketplace yang TIDAK ditemukan di Master SKU saat upload produk MP.
-- Sebelumnya data ini hanya muncul di ringkasan upload lalu hilang.
-- Dengan tabel ini, SKU tersebut bisa dilihat, difilter, dan ditindaklanjuti:
-- tambahkan ke Master SKU lalu upload ulang.
--
-- Idempoten: satu baris per (toko_mp_id, sku_mp).

CREATE TABLE IF NOT EXISTS sku_mp_tidak_cocok (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  toko_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  toko_mp_id    UUID NOT NULL REFERENCES marketplace_toko(id) ON DELETE CASCADE,
  sku_mp        VARCHAR(255) NOT NULL,
  sku_induk_mp  VARCHAR(255),
  nama_mp       VARCHAR(255) DEFAULT '',
  harga_real    NUMERIC(14,2) DEFAULT 0,
  stok          INTEGER DEFAULT 0,
  url_produk    TEXT,
  tayang        BOOLEAN NOT NULL DEFAULT TRUE,
  terakhir_lihat TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sku_mp_tidak_cocok_unik
  ON sku_mp_tidak_cocok (toko_mp_id, sku_mp);

CREATE INDEX IF NOT EXISTS idx_sku_mp_tidak_cocok_toko
  ON sku_mp_tidak_cocok (toko_id, terakhir_lihat DESC);

COMMENT ON TABLE sku_mp_tidak_cocok IS
  'SKU dari upload produk marketplace yang belum ada di Master SKU. Ditindaklanjuti dengan menambah SKU ke master lalu upload ulang.';
