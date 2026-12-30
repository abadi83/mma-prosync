-- Migration: 049_create_sku_komponen.sql
-- Komponen penyusun SKU Olahan / Produksi.
-- Satu baris = satu bahan atau satu biaya jasa pada satu SKU produksi.
--
-- Tipe komponen:
--   bahan_master : bahan diambil dari sku_master (HPP ikut harga beli terbaru)
--   bahan_manual : bahan bebas, nama + harga diketik user (mis. kayu triplex, sekrup)
--   jasa         : biaya jasa (mis. pengecatan, pembuatan) — qty selalu 1

CREATE TABLE IF NOT EXISTS sku_komponen (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  toko_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sku_olahan_id    UUID NOT NULL REFERENCES sku_master(id) ON DELETE CASCADE,

  tipe             VARCHAR(20) NOT NULL DEFAULT 'bahan_manual',
                   -- 'bahan_master' | 'bahan_manual' | 'jasa'
  komponen_sku_id  UUID REFERENCES sku_master(id) ON DELETE SET NULL,
  nama_bebas       VARCHAR(255),
  qty              NUMERIC(10,3) NOT NULL DEFAULT 1,
  harga_satuan     NUMERIC(14,2) NOT NULL DEFAULT 0,
  satuan           VARCHAR(50) DEFAULT 'pcs',
  urutan           INTEGER NOT NULL DEFAULT 0,
  catatan          VARCHAR(255),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sku_komponen_olahan
  ON sku_komponen (toko_id, sku_olahan_id, urutan);

CREATE INDEX IF NOT EXISTS idx_sku_komponen_bahan
  ON sku_komponen (komponen_sku_id);

COMMENT ON TABLE sku_komponen IS
  'Bahan & biaya jasa penyusun SKU produksi (lemari, coating, rakitan, dll).';
COMMENT ON COLUMN sku_komponen.tipe IS
  'bahan_master = dari sku_master, bahan_manual = diketik bebas, jasa = biaya jasa.';
COMMENT ON COLUMN sku_komponen.qty IS
  'Jumlah pemakaian bahan. Untuk tipe jasa selalu 1.';
COMMENT ON COLUMN sku_komponen.harga_satuan IS
  'Harga per satuan. Untuk bahan_master disinkronkan dari sku_master.harga_beli_baru.';
