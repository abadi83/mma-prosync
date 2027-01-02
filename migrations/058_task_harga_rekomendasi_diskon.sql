-- Migration: 058_task_harga_rekomendasi_diskon.sql
-- Perluas Task Harga:
--   1. Task bisa ber-JENIS: 'harga' (ubah harga jual) atau 'diskon' (pasang diskon di MP).
--   2. sku_toko_listing punya 'diskon_sistem' (diskon target dari pusat) yang dibandingkan
--      dengan diskon_persen yang terpasang sekarang.

-- 1. Kolom jenis & diskon target di sku_price_task.
ALTER TABLE sku_price_task ADD COLUMN IF NOT EXISTS jenis VARCHAR(20) NOT NULL DEFAULT 'harga';
ALTER TABLE sku_price_task ADD COLUMN IF NOT EXISTS diskon_target_persen NUMERIC(6,2);

COMMENT ON COLUMN sku_price_task.jenis IS
  'harga = ubah harga jual di MP; diskon = pasang diskon % di MP.';
COMMENT ON COLUMN sku_price_task.diskon_target_persen IS
  'Persen diskon yang harus dipasang di MP (khusus jenis diskon).';

-- 2. Diskon target dari pusat di sku_toko_listing.
ALTER TABLE sku_toko_listing ADD COLUMN IF NOT EXISTS diskon_sistem NUMERIC(6,2);

COMMENT ON COLUMN sku_toko_listing.diskon_sistem IS
  'Persen diskon target dari pusat (yang diinginkan dipasang di MP). Dibandingkan dengan diskon_persen.';
