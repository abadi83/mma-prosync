-- Migration: 054_add_sku_sub_kategori.sql
-- Menambah kolom sub kategori pada Master SKU.
--
-- Alasan: kategori SKU banyak yang kosong dan sub kategori belum punya tempat
-- penyimpanan. Sub kategori diisi dari daftar baku (tabel subkategori, migrasi
-- 053) lewat dropdown di form Tambah/Ubah SKU.
--
-- Kolom disimpan sebagai teks (bukan foreign key) supaya:
--   * alur simpan/ubah SKU, impor Excel, dan laporan yang sudah berjalan tidak
--     terpengaruh (tidak ada constraint baru yang bisa menggagalkan penyimpanan);
--   * daftar sub kategori bisa dirapikan tanpa memutus data SKU lama.
-- Idempoten.

ALTER TABLE sku_master ADD COLUMN IF NOT EXISTS sub_kategori VARCHAR(150);

COMMENT ON COLUMN sku_master.sub_kategori IS
  'Nama sub kategori (dipilih dari master kategori & sub kategori). Teks bebas, bukan foreign key.';
