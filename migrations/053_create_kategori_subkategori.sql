-- Migration: 053_create_kategori_subkategori.sql
-- Master kategori & sub kategori baku untuk isian kategori Master SKU.
-- Sebelumnya kategori SKU diisi teks bebas sehingga banyak yang kosong dan
-- penulisannya tidak seragam ('Material', 'material', 'MATERIAL', ...).
--
-- Catatan rancangan:
--   * sku_master.kategori TETAP berupa teks (VARCHAR) — tidak diubah menjadi FK
--     supaya alur simpan SKU, impor Excel, dan laporan yang sudah berjalan tidak
--     terpengaruh. Tabel di bawah hanya menyediakan DAFTAR PILIHAN untuk dropdown.
--   * Nama sub kategori di tabel ini unik di seluruh daftar (mis. "Kabel" hanya
--     ada di bawah "Listrik dan Lampu"), sehingga nilai yang dipilih bisa
--     disimpan apa adanya sebagai sub kategori SKU.
--   * Idempoten: aman dijalankan berulang (ON CONFLICT DO NOTHING).

-- ============================================================
-- 1. Kategori baku
-- ============================================================
CREATE TABLE IF NOT EXISTS kategori_sub (
  id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  toko_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kode       VARCHAR(20) NOT NULL,
  nama       VARCHAR(150) NOT NULL,
  urutan     INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_kategori_sub_toko_kode ON kategori_sub (toko_id, kode);
CREATE UNIQUE INDEX IF NOT EXISTS idx_kategori_sub_toko_nama ON kategori_sub (toko_id, LOWER(nama));

-- ============================================================
-- 2. Sub kategori (milik satu kategori)
-- ============================================================
CREATE TABLE IF NOT EXISTS subkategori (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  toko_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kategori_id UUID NOT NULL REFERENCES kategori_sub(id) ON DELETE CASCADE,
  kode        VARCHAR(20) NOT NULL,
  nama        VARCHAR(150) NOT NULL,
  urutan      INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subkategori_toko ON subkategori (toko_id);
CREATE INDEX IF NOT EXISTS idx_subkategori_kategori ON subkategori (kategori_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_subkategori_toko_kode ON subkategori (toko_id, kode);
CREATE UNIQUE INDEX IF NOT EXISTS idx_subkategori_toko_nama ON subkategori (toko_id, LOWER(nama));

COMMENT ON TABLE kategori_sub IS
  'Daftar kategori baku (dropdown Master SKU). Terpisah dari tabel kategori (produk/transaksi) yang sudah ada.';
COMMENT ON TABLE subkategori IS
  'Daftar sub kategori baku per kategori (dropdown Master SKU). Nama sub kategori unik per toko.';


-- ============================================================
-- 3. Isi daftar baku untuk toko default
--    (dijalankan hanya bila toko tsb sudah ada di tabel users)
-- ============================================================
INSERT INTO kategori_sub (toko_id, kode, nama, urutan)
SELECT u.id, v.kode, v.nama, v.urutan
  FROM users u
  CROSS JOIN (VALUES
    ('K01', 'Material Dasar', 1),
    ('K02', 'Besi dan Baja', 2),
    ('K03', 'Kayu dan Papan', 3),
    ('K04', 'Atap dan Plafon', 4),
    ('K05', 'Cat dan Finishing', 5),
    ('K06', 'Pipa dan Sanitasi', 6),
    ('K07', 'Listrik dan Lampu', 7),
    ('K08', 'Keramik dan Lantai', 8),
    ('K09', 'Paku, Baut dan Pengikat', 9),
    ('K10', 'Aksesoris Pintu, Jendela dan Furnitur', 10),
    ('K11', 'Lem dan Bahan Kimia', 11),
    ('K12', 'Alat Tukang Manual', 12),
    ('K13', 'Alat Listrik', 13),
    ('K14', 'Keselamatan Kerja', 14)
  ) AS v(kode, nama, urutan)
 WHERE u.id = COALESCE(NULLIF(current_setting('mma.toko_id', true), '')::uuid,
                       'a0a0a0a0-0000-0000-0000-000000000001'::uuid)
ON CONFLICT DO NOTHING;

INSERT INTO subkategori (toko_id, kategori_id, kode, nama, urutan)
SELECT k.toko_id, k.id, v.kode, v.nama, v.urutan
  FROM (VALUES
    ('K01', 'K01-01', 'Semen', 1),
    ('K01', 'K01-02', 'Pasir', 2),
    ('K01', 'K01-03', 'Batu dan Kerikil', 3),
    ('K01', 'K01-04', 'Bata dan Batako', 4),
    ('K01', 'K01-05', 'Bata Ringan (Hebel)', 5),
    ('K01', 'K01-06', 'Mortar Instan', 6),
    ('K02', 'K02-01', 'Besi Beton', 1),
    ('K02', 'K02-02', 'Besi Hollow', 2),
    ('K02', 'K02-03', 'Besi Siku', 3),
    ('K02', 'K02-04', 'Wiremesh', 4),
    ('K02', 'K02-05', 'Kawat', 5),
    ('K03', 'K03-01', 'Kaso dan Balok', 1),
    ('K03', 'K03-02', 'Reng', 2),
    ('K03', 'K03-03', 'Triplek', 3),
    ('K03', 'K03-04', 'Papan GRC', 4),
    ('K03', 'K03-05', 'Papan Gypsum', 5),
    ('K04', 'K04-01', 'Genteng', 1),
    ('K04', 'K04-02', 'Spandek', 2),
    ('K04', 'K04-03', 'Asbes', 3),
    ('K04', 'K04-04', 'Talang Air', 4),
    ('K04', 'K04-05', 'Rangka dan Profil Plafon', 5),
    ('K05', 'K05-01', 'Cat Tembok', 1),
    ('K05', 'K05-02', 'Cat Kayu dan Besi', 2),
    ('K05', 'K05-03', 'Cat Pelapis Anti Bocor', 3),
    ('K05', 'K05-04', 'Plamir dan Dempul', 4),
    ('K05', 'K05-05', 'Thinner', 5),
    ('K05', 'K05-06', 'Kuas dan Rol', 6),
    ('K05', 'K05-07', 'Amplas', 7)
  ) AS v(kategori_kode, kode, nama, urutan)
  JOIN kategori_sub k ON k.kode = v.kategori_kode
ON CONFLICT DO NOTHING;

INSERT INTO subkategori (toko_id, kategori_id, kode, nama, urutan)
SELECT k.toko_id, k.id, v.kode, v.nama, v.urutan
  FROM (VALUES
    ('K06', 'K06-01', 'Pipa PVC', 1),
    ('K06', 'K06-02', 'Sambungan Pipa', 2),
    ('K06', 'K06-03', 'Kran', 3),
    ('K06', 'K06-04', 'Shower', 4),
    ('K06', 'K06-05', 'Kloset', 5),
    ('K06', 'K06-06', 'Wastafel', 6),
    ('K06', 'K06-07', 'Saringan Air', 7),
    ('K07', 'K07-01', 'Kabel', 1),
    ('K07', 'K07-02', 'Saklar dan Stop Kontak', 2),
    ('K07', 'K07-03', 'MCB', 3),
    ('K07', 'K07-04', 'Fitting dan Steker', 4),
    ('K07', 'K07-05', 'Lampu', 5),
    ('K08', 'K08-01', 'Keramik Lantai', 1),
    ('K08', 'K08-02', 'Keramik Dinding', 2),
    ('K08', 'K08-03', 'Granit', 3),
    ('K08', 'K08-04', 'Perekat Keramik', 4),
    ('K08', 'K08-05', 'Nat', 5),
    ('K09', 'K09-01', 'Paku', 1),
    ('K09', 'K09-02', 'Sekrup', 2),
    ('K09', 'K09-03', 'Baut dan Mur', 3),
    ('K09', 'K09-04', 'Fisher', 4),
    ('K09', 'K09-05', 'Dynabolt', 5),
    ('K09', 'K09-06', 'Klem', 6),
    ('K10', 'K10-01', 'Engsel', 1),
    ('K10', 'K10-02', 'Kunci dan Gembok', 2),
    ('K10', 'K10-03', 'Handle', 3),
    ('K10', 'K10-04', 'Grendel', 4),
    ('K10', 'K10-05', 'Rel Laci', 5),
    ('K10', 'K10-06', 'Roda', 6),
    ('K11', 'K11-01', 'Lem Kayu', 1),
    ('K11', 'K11-02', 'Lem Pipa', 2),
    ('K11', 'K11-03', 'Lem Serbaguna', 3),
    ('K11', 'K11-04', 'Silikon Sealant', 4),
    ('K11', 'K11-05', 'Waterproofing', 5),
    ('K12', 'K12-01', 'Palu', 1),
    ('K12', 'K12-02', 'Gergaji', 2),
    ('K12', 'K12-03', 'Obeng', 3),
    ('K12', 'K12-04', 'Tang', 4),
    ('K12', 'K12-05', 'Kunci Pas dan Ring', 5),
    ('K12', 'K12-06', 'Meteran', 6),
    ('K12', 'K12-07', 'Cetok dan Roskam', 7),
    ('K12', 'K12-08', 'Waterpass', 8),
    ('K13', 'K13-01', 'Bor', 1),
    ('K13', 'K13-02', 'Gerinda', 2),
    ('K13', 'K13-03', 'Mesin Potong', 3),
    ('K13', 'K13-04', 'Mesin Las', 4),
    ('K13', 'K13-05', 'Mata Bor dan Mata Gerinda', 5),
    ('K14', 'K14-01', 'Sarung Tangan', 1),
    ('K14', 'K14-02', 'Helm Proyek', 2),
    ('K14', 'K14-03', 'Masker', 3),
    ('K14', 'K14-04', 'Kacamata Pelindung', 4),
    ('K14', 'K14-05', 'Sepatu Boot', 5)
  ) AS v(kategori_kode, kode, nama, urutan)
  JOIN kategori_sub k ON k.kode = v.kategori_kode
ON CONFLICT DO NOTHING;
