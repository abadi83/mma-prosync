-- Migration: 041_add_marketplace_pajak.sql
-- Pajak penjualan (PPN) per toko marketplace.
-- Mengikuti pola harga Web/Reseller (app/lib/hargaKanal.ts): pajak MENAIKKAN HPP efektif,
-- lalu harga & laba dihitung dari HPP efektif tersebut.
--   HPP efektif = HPP x (1 + pajak% / 100)

ALTER TABLE marketplace_toko ADD COLUMN IF NOT EXISTS pajak_persen NUMERIC(6,2) DEFAULT 0;

COMMENT ON COLUMN marketplace_toko.pajak_persen IS
  'Pajak penjualan (PPN) dalam persen. Menaikkan HPP efektif saat menghitung laba & harga usulan.';
