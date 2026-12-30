-- Migration: 047_add_sku_toko_listing_diskon.sql
-- Simpan diskon & harga manual per SKU per toko marketplace.
-- Tujuan: pemilik bisa menurunkan harga (diskon) agar kompetitif di toko tertentu,
-- tanpa mengubah harga toko lain dan tanpa menunggu upload ulang.
--
--   harga_manual        = harga tayang yang ditetapkan manual (NULL = pakai harga dari upload)
--   diskon_persen       = diskon dalam persen (0-100)
--   diskon_nominal      = diskon dalam rupiah
--   sumber_harga        = 'upload' (dari file) | 'manual' (ditetapkan user)

ALTER TABLE sku_toko_listing ADD COLUMN IF NOT EXISTS harga_manual NUMERIC(14,2);
ALTER TABLE sku_toko_listing ADD COLUMN IF NOT EXISTS diskon_persen NUMERIC(6,2) NOT NULL DEFAULT 0;
ALTER TABLE sku_toko_listing ADD COLUMN IF NOT EXISTS diskon_nominal NUMERIC(14,2) NOT NULL DEFAULT 0;
ALTER TABLE sku_toko_listing ADD COLUMN IF NOT EXISTS sumber_harga VARCHAR(20) NOT NULL DEFAULT 'upload';

COMMENT ON COLUMN sku_toko_listing.harga_manual IS
  'Harga tayang yang ditetapkan manual oleh user. NULL = ikut harga dari file upload.';
COMMENT ON COLUMN sku_toko_listing.diskon_persen IS
  'Diskon persen per SKU per toko (0-100). Dipakai saat menghitung harga akhir.';
COMMENT ON COLUMN sku_toko_listing.diskon_nominal IS
  'Diskon rupiah per SKU per toko. Dijumlahkan dengan diskon persen.';
COMMENT ON COLUMN sku_toko_listing.sumber_harga IS
  'upload = harga dari file marketplace; manual = harga ditetapkan user.';
