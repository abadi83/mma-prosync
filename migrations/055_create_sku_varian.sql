-- Migration: 055_create_sku_varian.sql
-- SKU Varian = SKU gabungan beberapa SKU komponen (mis. DYT-003+MUYA-049+AO-4-B).
--
-- Tujuan: menghitung ULANG HPP SKU yang sudah berlabel "share varian" agar lebih
-- presisi — komponen penyusun + biaya jasa + packaging + potongan fee marketplace,
-- lalu mengusulkan harga jual baru per toko marketplace.
--
-- Tabel `sku_komponen` (migrasi 049) sudah menjadi wadah komponen penyusun; di sini
-- kita:
--   1. Menambah TIPE komponen baru 'packaging' pada sku_komponen (kardus/lakban/bubble wrap).
--   2. Menambah kolom snapshot di sku_master untuk SKU Varian + perbandingan harga jual.
--
-- Kolom baru di sku_master:
--   sku_varian       : TRUE = SKU ini dihitung sebagai SKU Varian (gabungan komponen)
--   hpp_varian       : snapshot HPP presisi hasil hitung SKU Varian
--   varian_hash      : hash komponen+biaya untuk deteksi perubahan (mirip komponen_hash)
--   harga_jual_lama  : harga jual SEBELUM rekalkulasi (acuan perbandingan)
--   harga_jual_baru  : harga jual rekomendasi hasil rekalkulasi SKU Varian
--
-- Catatan: SKU Varian memakai kolom `tipe_stok`='share' + `parent_sku` yang sudah ada
-- (migrasi 033) supaya stok mengikuti induk, tidak dihitung satu per satu.

-- 1. Tipe komponen 'packaging' (kardus, lakban, bubble wrap, dll) cukup diterima di
--    kolom tipe yang sudah ada (VARCHAR). Tidak perlu ALTER tipe, hanya dokumentasi.
COMMENT ON COLUMN sku_komponen.tipe IS
  'bahan_master = dari sku_master, bahan_manual = diketik bebas, jasa = biaya jasa, packaging = kardus/lakban/bubble wrap.';

-- 2. Kolom snapshot SKU Varian di sku_master.
ALTER TABLE sku_master ADD COLUMN IF NOT EXISTS sku_varian BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE sku_master ADD COLUMN IF NOT EXISTS hpp_varian NUMERIC(14,2) DEFAULT 0;
ALTER TABLE sku_master ADD COLUMN IF NOT EXISTS varian_hash VARCHAR(64);
ALTER TABLE sku_master ADD COLUMN IF NOT EXISTS harga_jual_lama NUMERIC(14,2) DEFAULT 0;
ALTER TABLE sku_master ADD COLUMN IF NOT EXISTS harga_jual_baru NUMERIC(14,2) DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_sku_master_varian
  ON sku_master (toko_id, sku_varian)
  WHERE sku_varian = TRUE;

COMMENT ON COLUMN sku_master.sku_varian IS
  'TRUE bila SKU ini dihitung sebagai SKU Varian (gabungan beberapa SKU komponen).';
COMMENT ON COLUMN sku_master.hpp_varian IS
  'Snapshot HPP presisi hasil rekalkulasi SKU Varian (komponen + jasa + packaging + beban).';
COMMENT ON COLUMN sku_master.varian_hash IS
  'Hash komponen+biaya SKU Varian untuk mendeteksi perubahan harga bahan.';
COMMENT ON COLUMN sku_master.harga_jual_lama IS
  'Harga jual SEBELUM rekalkulasi SKU Varian — acuan perbandingan lama vs baru.';
COMMENT ON COLUMN sku_master.harga_jual_baru IS
  'Harga jual rekomendasi hasil rekalkulasi SKU Varian (belum tentu diterapkan ke harga_jual).';
