-- Migration: 039_create_sku_toko_listing.sql
-- Jembatan SKU Master Data <-> Toko Marketplace.
-- Satu baris = satu SKU tayang di satu toko marketplace, lengkap dengan harga real,
-- potongan marketplace, dan laba saat terakhir disinkronkan.
--
-- Sumber data: upload produk per marketplace per toko (lihat sku_toko_listing.sumber).
-- Tabel ini TIDAK menggantikan sku_master maupun marketplace_toko; hanya relasi.

CREATE TABLE IF NOT EXISTS sku_toko_listing (
  id                   UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  toko_id              UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sku_id               UUID NOT NULL REFERENCES sku_master(id) ON DELETE CASCADE,
  toko_mp_id           UUID NOT NULL REFERENCES marketplace_toko(id) ON DELETE CASCADE,

  -- identitas versi marketplace (boleh beda dari SKU internal)
  sku_mp               VARCHAR(255),
  nama_mp              VARCHAR(255),
  url_produk           TEXT,

  -- harga & biaya REAL saat sinkron
  harga_real           NUMERIC(14,2),
  harga_setelah_diskon NUMERIC(14,2),
  fee_persen           NUMERIC(6,2)  DEFAULT 0,
  fee_nominal          NUMERIC(14,2) DEFAULT 0,
  hpp_snapshot         NUMERIC(14,2) DEFAULT 0,
  laba                 NUMERIC(14,2),
  margin_persen        NUMERIC(6,2),

  -- status
  tayang               BOOLEAN NOT NULL DEFAULT TRUE,
  sumber               VARCHAR(20) NOT NULL DEFAULT 'upload', -- upload | manual | finkami
  terakhir_sync        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Satu SKU hanya boleh punya satu listing per toko marketplace.
CREATE UNIQUE INDEX IF NOT EXISTS idx_sku_toko_listing_unik
  ON sku_toko_listing (sku_id, toko_mp_id);

CREATE INDEX IF NOT EXISTS idx_sku_toko_listing_toko
  ON sku_toko_listing (toko_mp_id, tayang);

CREATE INDEX IF NOT EXISTS idx_sku_toko_listing_sku
  ON sku_toko_listing (sku_id);

-- Fee tambahan per toko marketplace (dipakai saat menghitung laba per listing).
ALTER TABLE marketplace_toko ADD COLUMN IF NOT EXISTS fee_nominal INTEGER DEFAULT 0;
ALTER TABLE marketplace_toko ADD COLUMN IF NOT EXISTS fee_lain    NUMERIC(6,2) DEFAULT 0;
