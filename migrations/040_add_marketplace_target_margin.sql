-- Migration: 040_add_marketplace_target_margin.sql
-- Target margin penjualan per toko marketplace.
-- Dipakai untuk menghitung "Harga Usulan" di panel Tayang Marketplace:
--   harga usulan = (HPP + biaya tetap) / (1 - fee% - target margin%)
-- Harga usulan hanya SARAN; tidak mengubah harga tayang di marketplace.

ALTER TABLE marketplace_toko ADD COLUMN IF NOT EXISTS target_margin_persen NUMERIC(6,2) DEFAULT 0;

COMMENT ON COLUMN marketplace_toko.target_margin_persen IS
  'Target margin penjualan (%) untuk menghitung harga usulan per SKU di toko ini.';
