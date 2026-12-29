-- Migration: 042_add_sku_toko_listing_sku_induk.sql
-- Simpan SKU induk versi marketplace (kolom "SKU Induk" pada file Shopee/TikTok/Lazada).
-- Dipakai untuk mengenali relasi varian saat upload:
--   baris A: SKU Induk = 200646, SKU = 200973  -> 200973 varian dari 200646
--   baris B: SKU Induk = (kosong), SKU = 200646 -> 200646 adalah induk
-- Tidak mengubah sku_master; hanya metadata listing marketplace.

ALTER TABLE sku_toko_listing ADD COLUMN IF NOT EXISTS sku_induk_mp VARCHAR(255);

CREATE INDEX IF NOT EXISTS idx_sku_toko_listing_induk
  ON sku_toko_listing (sku_induk_mp)
  WHERE sku_induk_mp IS NOT NULL;

COMMENT ON COLUMN sku_toko_listing.sku_induk_mp IS
  'SKU induk versi marketplace (dari kolom SKU Induk file upload). NULL bila bukan varian.';
