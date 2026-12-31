-- Migration: 051_create_stok_opname.sql
-- Sesi stok opname: satu baris per SKU per sesi, menyimpan stok sistem saat
-- opname dimulai (baseline) dan hasil hitung fisik. Dipakai untuk:
--   * rekap selisih opname yang TIDAK hilang setelah stok master diperbarui
--   * halaman Laporan Stok (tab Stok) membaca angka yang benar dari sku_master
--
-- sku disimpan sebagai kode (bukan FK) karena opname harus tetap tercatat
-- walau SKU dihapus dari master.

CREATE TABLE IF NOT EXISTS stok_opname_sesi (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  toko_id       UUID REFERENCES users(id) ON DELETE CASCADE,
  tanggal       DATE NOT NULL DEFAULT CURRENT_DATE,
  keterangan    VARCHAR(255) NOT NULL DEFAULT '',
  total_sku     INTEGER NOT NULL DEFAULT 0,
  total_selisih INTEGER NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stok_opname_sesi_toko_tanggal
  ON stok_opname_sesi (toko_id, tanggal DESC);

CREATE TABLE IF NOT EXISTS stok_opname_item (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  sesi_id         UUID NOT NULL REFERENCES stok_opname_sesi(id) ON DELETE CASCADE,
  toko_id         UUID REFERENCES users(id) ON DELETE CASCADE,
  sku             VARCHAR(255) NOT NULL,
  nama            VARCHAR(255) NOT NULL DEFAULT '',
  stok_sistem     INTEGER NOT NULL DEFAULT 0,
  stok_fisik      INTEGER NOT NULL DEFAULT 0,
  selisih         INTEGER NOT NULL DEFAULT 0,
  hpp             NUMERIC(14,2) NOT NULL DEFAULT 0,
  nilai_selisih   NUMERIC(14,2) NOT NULL DEFAULT 0,
  keterangan      VARCHAR(255) NOT NULL DEFAULT '',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stok_opname_item_sesi
  ON stok_opname_item (sesi_id);

CREATE INDEX IF NOT EXISTS idx_stok_opname_item_sku
  ON stok_opname_item (toko_id, sku);

COMMENT ON TABLE stok_opname_sesi IS
  'Satu baris per sesi stok opname (tanggal + rekap total SKU & total selisih).';
COMMENT ON TABLE stok_opname_item IS
  'Rincian hitung fisik per SKU; stok_sistem = baseline saat opname dimulai.';
