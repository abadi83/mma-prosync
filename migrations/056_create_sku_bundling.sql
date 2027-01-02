-- Migration: 056_create_sku_bundling.sql
-- SKU Bundling = SKU BARU yang terbentuk dari gabungan beberapa SKU komponen existing.
--
-- Bedanya dengan SKU Varian (mengedit SKU existing yang sudah berlabel share):
--   - Bundling MEMBUAT SKU baru (mis. "BNDL-DYT-003+MUYA-049+AO-4-B").
--   - Komponen penyusunnya murni SKU master lain (tanpa packaging/jasa manual).
--   - Kode SKU digenerate otomatis: 'BNDL-' + kode tiap komponen digabung '+'.
--
-- Kolom yang dipakai masih sama dengan SKU Varian (sku_varian, hpp_varian, varian_hash,
-- harga_jual_lama, harga_jual_baru). Di sini kita tambah penanda bundling:
--   sku_bundling : TRUE = SKU ini hasil bundling (badge 🎁)
--   bundling_hash: hash komponen untuk deteksi perubahan HPP bahan

ALTER TABLE sku_master ADD COLUMN IF NOT EXISTS sku_bundling BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE sku_master ADD COLUMN IF NOT EXISTS bundling_hash VARCHAR(64);

CREATE INDEX IF NOT EXISTS idx_sku_master_bundling
  ON sku_master (toko_id, sku_bundling)
  WHERE sku_bundling = TRUE;

COMMENT ON COLUMN sku_master.sku_bundling IS
  'TRUE bila SKU ini hasil bundling (gabungan beberapa SKU komponen).';
COMMENT ON COLUMN sku_master.bundling_hash IS
  'Hash komponen bundling untuk mendeteksi perubahan HPP bahan.';
