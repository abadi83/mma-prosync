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
