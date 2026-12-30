-- Migration: 050_add_sku_produksi_kolom.sql
-- Tandai SKU sebagai hasil produksi/rakitan dan simpan snapshot HPP hasilnya.
--
--   sku_produksi  : TRUE = SKU olahan/produksi (badge 🔧)
--   hpp_produksi  : hasil hitung komponen + jasa (snapshot, tidak otomatis mengubah harga_beli_baru)
--   komponen_hash : hash ringkasan komponen + harga, untuk mendeteksi perubahan HPP bahan

ALTER TABLE sku_master ADD COLUMN IF NOT EXISTS sku_produksi BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE sku_master ADD COLUMN IF NOT EXISTS hpp_produksi NUMERIC(14,2) DEFAULT 0;
ALTER TABLE sku_master ADD COLUMN IF NOT EXISTS komponen_hash VARCHAR(64);

CREATE INDEX IF NOT EXISTS idx_sku_master_produksi
  ON sku_master (toko_id, sku_produksi)
  WHERE sku_produksi = TRUE;

COMMENT ON COLUMN sku_master.sku_produksi IS
  'TRUE bila SKU ini hasil produksi/rakitan (bukan dibeli langsung dari supplier).';
COMMENT ON COLUMN sku_master.hpp_produksi IS
  'HPP hasil hitung komponen + biaya jasa. Dipakai sebagai acuan harga produksi.';
COMMENT ON COLUMN sku_master.komponen_hash IS
  'Hash komponen + harga, dipakai mendeteksi perubahan HPP bahan.';
