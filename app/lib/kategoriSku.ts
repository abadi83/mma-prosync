/**
 * Helper daftar kategori & sub kategori baku untuk form SKU.
 *
 * Nilai yang disimpan ke sku_master tetap teks: `kategori` (nama kategori) dan
 * `subKategori` (nama sub kategori). Daftar pilihan diambil dari /api/kategori-sub.
 */

export interface SubKategoriPilihan {
  id: string;
  kode: string;
  nama: string;
  urutan: number;
}

export interface KategoriPilihan {
  id: string;
  kode: string;
  nama: string;
  urutan: number;
  sub: SubKategoriPilihan[];
}

/** Daftar cadangan bila /api/kategori-sub belum bisa diakses (mis. migrasi belum jalan). */
export const KATEGORI_CADANGAN: KategoriPilihan[] = [
  ['K01', 'Material Dasar', ['Semen', 'Pasir', 'Batu dan Kerikil', 'Bata dan Batako', 'Bata Ringan (Hebel)', 'Mortar Instan']],
  ['K02', 'Besi dan Baja', ['Besi Beton', 'Besi Hollow', 'Besi Siku', 'Wiremesh', 'Kawat']],
  ['K03', 'Kayu dan Papan', ['Kaso dan Balok', 'Reng', 'Triplek', 'Papan GRC', 'Papan Gypsum']],
  ['K04', 'Atap dan Plafon', ['Genteng', 'Spandek', 'Asbes', 'Talang Air', 'Rangka dan Profil Plafon']],
  ['K05', 'Cat dan Finishing', ['Cat Tembok', 'Cat Kayu dan Besi', 'Cat Pelapis Anti Bocor', 'Plamir dan Dempul', 'Thinner', 'Kuas dan Rol', 'Amplas']],
  ['K06', 'Pipa dan Sanitasi', ['Pipa PVC', 'Sambungan Pipa', 'Kran', 'Shower', 'Kloset', 'Wastafel', 'Saringan Air']],
  ['K07', 'Listrik dan Lampu', ['Kabel', 'Saklar dan Stop Kontak', 'MCB', 'Fitting dan Steker', 'Lampu']],
  ['K08', 'Keramik dan Lantai', ['Keramik Lantai', 'Keramik Dinding', 'Granit', 'Perekat Keramik', 'Nat']],
  ['K09', 'Paku, Baut dan Pengikat', ['Paku', 'Sekrup', 'Baut dan Mur', 'Fisher', 'Dynabolt', 'Klem']],
  ['K10', 'Aksesoris Pintu, Jendela dan Furnitur', ['Engsel', 'Kunci dan Gembok', 'Handle', 'Grendel', 'Rel Laci', 'Roda']],
  ['K11', 'Lem dan Bahan Kimia', ['Lem Kayu', 'Lem Pipa', 'Lem Serbaguna', 'Silikon Sealant', 'Waterproofing']],
  ['K12', 'Alat Tukang Manual', ['Palu', 'Gergaji', 'Obeng', 'Tang', 'Kunci Pas dan Ring', 'Meteran', 'Cetok dan Roskam', 'Waterpass']],
  ['K13', 'Alat Listrik', ['Bor', 'Gerinda', 'Mesin Potong', 'Mesin Las', 'Mata Bor dan Mata Gerinda']],
  ['K14', 'Keselamatan Kerja', ['Sarung Tangan', 'Helm Proyek', 'Masker', 'Kacamata Pelindung', 'Sepatu Boot']],
].map(([kode, nama, sub], i) => ({
  id: `cadangan-${kode}`,
  kode: kode as string,
  nama: nama as string,
  urutan: i + 1,
  sub: (sub as string[]).map((s, j) => ({
    id: `cadangan-${kode}-${j + 1}`,
    kode: `${kode as string}-${String(j + 1).padStart(2, '0')}`,
    nama: s,
    urutan: j + 1,
  })),
}));

/** Nama kategori untuk sebuah sub kategori ('' bila tidak dikenal). */
export function kategoriDariSub(daftar: KategoriPilihan[], subNama: string): string {
  const cari = String(subNama || '').trim().toLowerCase();
  if (!cari) return '';
  for (const k of daftar) {
    if (k.sub.some(s => s.nama.trim().toLowerCase() === cari)) return k.nama;
  }
  return '';
}

/** Sub kategori milik satu kategori (pencocokan nama tidak peka huruf besar/kecil). */
export function subDariKategori(daftar: KategoriPilihan[], kategoriNama: string): SubKategoriPilihan[] {
  const cari = String(kategoriNama || '').trim().toLowerCase();
  const ketemu = daftar.find(k => k.nama.trim().toLowerCase() === cari);
  return ketemu ? ketemu.sub : [];
}

/** Daftar nama kategori yang ada + nilai lain yang sudah terpakai di data SKU. */
export function opsiKategori(daftar: KategoriPilihan[], terpakai: string[] = []): string[] {
  const keluar: string[] = [];
  const kunci = new Set<string>();
  const tambah = (nama: string) => {
    const n = String(nama || '').trim();
    if (!n) return;
    const k = n.toLowerCase();
    if (kunci.has(k)) return;
    kunci.add(k);
    keluar.push(n);
  };
  for (const k of daftar) tambah(k.nama);
  for (const t of terpakai) tambah(t);
  return keluar;
}

/** Daftar nama sub kategori untuk satu kategori + nilai lain yang sudah terpakai. */
export function opsiSubKategori(
  daftar: KategoriPilihan[],
  kategoriNama: string,
  terpakai: string[] = [],
): string[] {
  const keluar: string[] = [];
  const kunci = new Set<string>();
  const tambah = (nama: string) => {
    const n = String(nama || '').trim();
    if (!n) return;
    const k = n.toLowerCase();
    if (kunci.has(k)) return;
    kunci.add(k);
    keluar.push(n);
  };
  for (const s of subDariKategori(daftar, kategoriNama)) tambah(s.nama);
  for (const t of terpakai) tambah(t);
  return keluar;
}
