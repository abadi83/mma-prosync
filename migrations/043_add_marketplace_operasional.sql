-- Migration: 043_add_marketplace_operasional.sql
-- Biaya operasional (%) per toko marketplace.
-- Menutup biaya yang TIDAK termasuk fee marketplace: iklan, packing, kirim ke gudang,
-- retur, admin. Dipotong dari uang diterima, sehingga margin benar-benar "bersih".
--   diterima = harga - fee% - biaya tetap - (harga x operasional% / 100)

ALTER TABLE marketplace_toko ADD COLUMN IF NOT EXISTS operasional_persen NUMERIC(6,2) DEFAULT 0;

COMMENT ON COLUMN marketplace_toko.operasional_persen IS
  'Biaya operasional (%) di luar fee marketplace: iklan, packing, kirim, retur, admin.';
