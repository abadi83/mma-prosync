import { query } from '@/lib/db';

const DEFAULT_TOKO = process.env.DEFAULT_TOKO_ID || 'a0a0a0a0-0000-0000-0000-000000000001';

export interface SkuMpTidakCocok {
  id: string;
  tokoMpId: string;
  tokoNama: string;
  marketplace: string;
  skuMp: string;
  skuIndukMp: string;
  namaMp: string;
  hargaReal: number;
  stok: number;
  urlProduk: string;
  tayang: boolean;
  terakhirLihat: string;
}

export interface ItemTidakCocok {
  skuMp: string;
  skuIndukMp?: string;
  namaMp?: string;
  hargaReal?: number;
  stok?: number;
  urlProduk?: string;
  tayang?: boolean;
}

function mapRow(row: any): SkuMpTidakCocok {
  return {
    id: row.id,
    tokoMpId: row.toko_mp_id,
    tokoNama: row.toko_nama || '',
    marketplace: row.marketplace || '',
    skuMp: row.sku_mp || '',
    skuIndukMp: row.sku_induk_mp || '',
    namaMp: row.nama_mp || '',
    hargaReal: Number(row.harga_real || 0),
    stok: Number(row.stok || 0),
    urlProduk: row.url_produk || '',
    tayang: row.tayang !== false,
    terakhirLihat: row.terakhir_lihat ? new Date(row.terakhir_lihat).toISOString() : '',
  };
}

/**
 * Simpan/refresh daftar SKU MP yang tidak cocok dengan Master SKU.
 * Idempoten per (toko_mp_id, sku_mp): upload berulang hanya memperbarui.
 */
export async function simpanTidakCocok(
  items: ItemTidakCocok[],
  tokoMpId: string,
  tokoId?: string
): Promise<number> {
  const owner = tokoId || DEFAULT_TOKO;
  let tersimpan = 0;

  for (const it of Array.isArray(items) ? items : []) {
    const skuMp = String(it.skuMp || '').trim();
    if (!skuMp) continue;
    try {
      await query(
        `INSERT INTO sku_mp_tidak_cocok
           (toko_id, toko_mp_id, sku_mp, sku_induk_mp, nama_mp, harga_real, stok, url_produk, tayang, terakhir_lihat)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,NOW())
         ON CONFLICT (toko_mp_id, sku_mp) DO UPDATE SET
           sku_induk_mp = EXCLUDED.sku_induk_mp,
           nama_mp = EXCLUDED.nama_mp,
           harga_real = EXCLUDED.harga_real,
           stok = EXCLUDED.stok,
           url_produk = EXCLUDED.url_produk,
           tayang = EXCLUDED.tayang,
           terakhir_lihat = NOW(),
           updated_at = NOW()`,
        [
          owner, tokoMpId, skuMp,
          it.skuIndukMp || '', it.namaMp || '',
          Number(it.hargaReal) || 0, Number(it.stok) || 0,
          it.urlProduk || '', it.tayang !== false,
        ]
      );
      tersimpan++;
    } catch (err) {
      // Satu baris gagal tidak boleh menghentikan sisanya.
      console.error('simpanTidakCocok gagal:', skuMp, (err as any)?.message);
    }
  }
  return tersimpan;
}

/** Hapus dari daftar bila SKU sekarang sudah ada di Master SKU. */
export async function hapusSudahCocok(skuMps: string[], tokoMpId: string, tokoId?: string): Promise<number> {
  const list = (Array.isArray(skuMps) ? skuMps : []).map(s => String(s || '').trim()).filter(Boolean);
  if (list.length === 0) return 0;
  const { rowCount } = await query(
    'DELETE FROM sku_mp_tidak_cocok WHERE toko_id = $1 AND toko_mp_id = $2 AND sku_mp = ANY($3)',
    [tokoId || DEFAULT_TOKO, tokoMpId, list]
  );
  return rowCount || 0;
}

/** Daftar SKU MP yang belum terdaftar di Master SKU. */
export async function getTidakCocok(tokoId?: string, tokoMpId?: string): Promise<SkuMpTidakCocok[]> {
  const params: any[] = [tokoId || DEFAULT_TOKO];
  let sql = `SELECT t.*, k.nama AS toko_nama, k.marketplace
               FROM sku_mp_tidak_cocok t
               JOIN marketplace_toko k ON k.id = t.toko_mp_id
              WHERE t.toko_id = $1`;
  if (tokoMpId) { params.push(tokoMpId); sql += ' AND t.toko_mp_id = $2'; }
  sql += ' ORDER BY t.marketplace, k.nama, t.sku_mp';
  const { rows } = await query(sql, params);
  return rows.map(mapRow);
}

/** Ringkasan jumlah per toko marketplace. */
export async function ringkasTidakCocok(tokoId?: string): Promise<Array<{ tokoMpId: string; tokoNama: string; marketplace: string; jumlah: number }>> {
  const { rows } = await query(
    `SELECT t.toko_mp_id, k.nama AS toko_nama, k.marketplace, COUNT(*)::int AS jumlah
       FROM sku_mp_tidak_cocok t
       JOIN marketplace_toko k ON k.id = t.toko_mp_id
      WHERE t.toko_id = $1
      GROUP BY t.toko_mp_id, k.nama, k.marketplace
      ORDER BY k.marketplace, k.nama`,
    [tokoId || DEFAULT_TOKO]
  );
  return rows.map(r => ({
    tokoMpId: r.toko_mp_id,
    tokoNama: r.toko_nama || '',
    marketplace: r.marketplace || '',
    jumlah: Number(r.jumlah || 0),
  }));
}

/** Hapus satu baris (mis. abaikan SKU yang memang tidak dipakai). */
export async function hapusTidakCocok(id: string, tokoId?: string): Promise<boolean> {
  const { rowCount } = await query(
    'DELETE FROM sku_mp_tidak_cocok WHERE id = $1 AND toko_id = $2',
    [id, tokoId || DEFAULT_TOKO]
  );
  return (rowCount || 0) > 0;
}
