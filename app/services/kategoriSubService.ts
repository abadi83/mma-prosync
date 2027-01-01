import { query, queryRow } from '@/lib/db';

/**
 * Master kategori & sub kategori baku untuk isian kategori SKU.
 *
 * Nilai kategori pada sku_master tetap berupa TEKS. Daftar di sini hanya
 * menyediakan pilihan (dropdown) supaya kategori tidak kosong dan seragam.
 * Disimpan di dua tabel: `kategori_sub` (kategori) dan `subkategori` (anak).
 */
export interface SubKategoriItem {
  id: string;
  kode: string;
  nama: string;
  urutan: number;
}

export interface KategoriBakuItem {
  id: string;
  kode: string;
  nama: string;
  urutan: number;
  sub: SubKategoriItem[];
}

const DEFAULT_TOKO = process.env.DEFAULT_TOKO_ID || 'a0a0a0a0-0000-0000-0000-000000000001';

/** Seluruh kategori beserta sub kategori miliknya, urut sesuai `urutan`. */
export async function getKategoriSub(tokoId?: string): Promise<KategoriBakuItem[]> {
  const { rows } = await query(
    `SELECT k.id, k.kode, k.nama, k.urutan,
            COALESCE(
              JSON_AGG(
                JSON_BUILD_OBJECT('id', s.id, 'kode', s.kode, 'nama', s.nama, 'urutan', s.urutan)
                ORDER BY s.urutan, s.nama
              ) FILTER (WHERE s.id IS NOT NULL),
              '[]'::json
            ) AS sub
       FROM kategori_sub k
       LEFT JOIN subkategori s ON s.kategori_id = k.id
      WHERE k.toko_id = $1
      GROUP BY k.id, k.kode, k.nama, k.urutan
      ORDER BY k.urutan, k.nama`,
    [tokoId || DEFAULT_TOKO]
  );
  return rows.map((r: any) => ({
    id: r.id, kode: r.kode, nama: r.nama, urutan: Number(r.urutan || 0),
    sub: Array.isArray(r.sub) ? r.sub.map((s: any) => ({
      id: s.id, kode: s.kode, nama: s.nama, urutan: Number(s.urutan || 0),
    })) : [],
  }));
}

export type SimpanKategoriHasil =
  | { ok: true; kategori: KategoriBakuItem[] }
  | { ok: false; error: string };

type BarisKategori = { tokoId: string; kode: string; nama: string; urutan: number; sub: { kode: string; nama: string }[] };

/**
 * Ganti SELURUH daftar kategori & sub kategori satu toko.
 * Dipakai oleh tab Kategori SKU (impor CSV / tambah / hapus) supaya daftar bisa
 * dirapikan sekaligus. Kategori yang masih dipakai SKU tidak terpengaruh karena
 * sku_master.kategori tidak dirujuk sebagai foreign key.
 */
export async function simpanKategoriSub(
  daftar: { kode?: string; nama?: string; sub?: { kode?: string; nama?: string }[] }[],
  tokoId?: string
): Promise<SimpanKategoriHasil> {
  const owner = tokoId || DEFAULT_TOKO;
  if (!Array.isArray(daftar) || daftar.length === 0) {
    return { ok: false, error: 'Daftar kategori kosong.' };
  }

  const bersih: BarisKategori[] = [];
  const namaKategori = new Set<string>();
  const namaSub = new Set<string>();
  for (let i = 0; i < daftar.length; i++) {
    const k = daftar[i] || {};
    const nama = String(k.nama || '').trim();
    if (!nama) return { ok: false, error: `Baris ${i + 1}: nama kategori wajib diisi.` };
    const kunci = nama.toLowerCase();
    if (namaKategori.has(kunci)) return { ok: false, error: `Kategori "${nama}" ditulis lebih dari sekali.` };
    namaKategori.add(kunci);

    const subBersih: { kode: string; nama: string }[] = [];
    for (const s of Array.isArray(k.sub) ? k.sub : []) {
      const namaS = String(s?.nama || '').trim();
      if (!namaS) continue;
      const kunciS = namaS.toLowerCase();
      if (namaSub.has(kunciS)) return { ok: false, error: `Sub kategori "${namaS}" ditulis lebih dari sekali.` };
      namaSub.add(kunciS);
      subBersih.push({ kode: String(s?.kode || '').trim(), nama: namaS });
    }

    bersih.push({
      tokoId: owner,
      kode: String(k.kode || '').trim() || `K${String(i + 1).padStart(2, '0')}`,
      nama,
      urutan: i + 1,
      sub: subBersih,
    });
  }

  // Ganti utuh: hapus daftar lama lalu isi ulang dalam satu transaksi implisit
  // (satu query per tabel) supaya tidak ada daftar setengah jadi.
  await query('DELETE FROM subkategori WHERE toko_id = $1', [owner]);
  await query('DELETE FROM kategori_sub WHERE toko_id = $1', [owner]);

  for (const k of bersih) {
    const kat = await queryRow(
      `INSERT INTO kategori_sub (toko_id, kode, nama, urutan) VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [k.tokoId, k.kode, k.nama, k.urutan]
    );
    if (!kat) return { ok: false, error: `Gagal menyimpan kategori "${k.nama}".` };
    for (let j = 0; j < k.sub.length; j++) {
      const s = k.sub[j];
      await query(
        `INSERT INTO subkategori (toko_id, kategori_id, kode, nama, urutan)
         VALUES ($1, $2, $3, $4, $5)`,
        [k.tokoId, kat.id, s.kode || `${k.kode}-${String(j + 1).padStart(2, '0')}`, s.nama, j + 1]
      );
    }
  }

  return { ok: true, kategori: await getKategoriSub(owner) };
}

/** Baris kategori mentah dari sku_master yang belum terdaftar di kategori_sub. */
export interface KategoriMentahItem {
  nama: string;
  jumlahSku: number;
}

/**
 * Daftar nilai kolom `sku_master.kategori` yang BELUM ada di tabel `kategori_sub`
 * (disebut "kategori mentah" — berasal dari upload Excel, bukan daftar resmi).
 * Nilai kosong / 'nan' diabaikan. Dikembalikan terurut dari yang paling banyak dipakai.
 */
export async function getKategoriMentah(tokoId?: string): Promise<KategoriMentahItem[]> {
  const owner = tokoId || DEFAULT_TOKO;
  const { rows } = await query(
    `SELECT TRIM(m.kategori) AS nama, COUNT(*)::int AS "jumlahSku"
       FROM sku_master m
      WHERE COALESCE(TRIM(m.kategori), '') <> ''
        AND LOWER(TRIM(m.kategori)) <> 'nan'
        AND NOT EXISTS (
              SELECT 1 FROM kategori_sub k
               WHERE k.toko_id = $1 AND LOWER(TRIM(k.nama)) = LOWER(TRIM(m.kategori))
            )
      GROUP BY TRIM(m.kategori)
      ORDER BY COUNT(*) DESC, TRIM(m.kategori)`,
    [owner]
  );
  return rows.map((r: any) => ({ nama: r.nama, jumlahSku: Number(r.jumlahSku || 0) }));
}

/**
 * Daftarkan satu kategori (nama) ke tabel kategori_sub, urutan otomatis setelah
 * kategori terakhir. Dipakai tombol "Daftarkan" pada kategori mentah dari Excel.
 * Idempoten terhadap nama (case-insensitive): bila sudah ada, kembalikan yang lama.
 */
export async function daftarkanKategori(nama: string, tokoId?: string): Promise<KategoriBakuItem | null> {
  const owner = tokoId || DEFAULT_TOKO;
  const namaBersih = String(nama || '').trim();
  if (!namaBersih) return null;

  // Cek duplikat (case-insensitive) — pakai unique index yang sudah ada.
  const ada = await queryRow(
    `SELECT id FROM kategori_sub WHERE toko_id = $1 AND LOWER(nama) = LOWER($2)`,
    [owner, namaBersih]
  );
  if (ada) return (await getKategoriSub(owner)).find((k: any) => k.id === ada.id) || null;

  const baris = await queryRow<{ id: string; urutan: number }>(
    `INSERT INTO kategori_sub (toko_id, kode, nama, urutan)
     VALUES (
       $1,
       'K' || LPAD((COALESCE((SELECT MAX(urutan) FROM kategori_sub WHERE toko_id = $1), 0) + 1)::text, 2, '0'),
       $2,
       COALESCE((SELECT MAX(urutan) FROM kategori_sub WHERE toko_id = $1), 0) + 1
     )
     RETURNING id, urutan`,
    [owner, namaBersih]
  );
  if (!baris) return null;
  return (await getKategoriSub(owner)).find((k: any) => k.id === baris.id) || null;
}

/** Tambah sub kategori ke sebuah kategori (id), urutan otomatis. */
export async function tambahSubKategori(kategoriId: string, nama: string, tokoId?: string): Promise<SubKategoriItem | null> {
  const owner = tokoId || DEFAULT_TOKO;
  const namaBersih = String(nama || '').trim();
  if (!namaBersih) return null;

  const kategori = await queryRow<{ kode: string }>(
    `SELECT kode FROM kategori_sub WHERE id = $1 AND toko_id = $2`,
    [kategoriId, owner]
  );
  if (!kategori) return null;

  const kode = `${kategori.kode}-${String(
    ((await queryRow<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM subkategori WHERE kategori_id = $1`, [kategoriId]
    ))?.n || 0) + 1
  ).padStart(2, '0')}`;

  const baris = await queryRow(
    `INSERT INTO subkategori (toko_id, kategori_id, kode, nama, urutan)
     VALUES ($1, $2, $3, $4, COALESCE((SELECT MAX(urutan) FROM subkategori WHERE kategori_id = $2), 0) + 1)
     RETURNING id, kode, nama, urutan`,
    [owner, kategoriId, kode, namaBersih]
  );
  if (!baris) return null;
  return { id: baris.id, kode: baris.kode, nama: baris.nama, urutan: Number(baris.urutan || 0) };
}

/** Hapus satu kategori beserta sub kategorinya (ON DELETE CASCADE). */
export async function hapusKategori(id: string, tokoId?: string): Promise<boolean> {
  const owner = tokoId || DEFAULT_TOKO;
  const { rowCount } = await query(
    `DELETE FROM kategori_sub WHERE id = $1 AND toko_id = $2`,
    [id, owner]
  );
  return (rowCount || 0) > 0;
}

/** Hapus satu sub kategori. */
export async function hapusSubKategori(id: string, tokoId?: string): Promise<boolean> {
  const owner = tokoId || DEFAULT_TOKO;
  const { rowCount } = await query(
    `DELETE FROM subkategori WHERE id = $1 AND toko_id = $2`,
    [id, owner]
  );
  return (rowCount || 0) > 0;
}
