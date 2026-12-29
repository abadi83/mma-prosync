import { query } from '@/lib/db';
import { hitungListing } from '@/app/lib/skuTokoListing';

export interface SkuTokoListing {
  id: string;
  skuId: string;
  tokoMpId: string;
  tokoNama: string;
  marketplace: string;
  skuMp: string;
  skuIndukMp: string;
  namaMp: string;
  urlProduk: string;
  hargaReal: number | null;
  hargaSetelahDiskon: number | null;
  feePersen: number;
  feeNominal: number;
  hppSnapshot: number;
  laba: number | null;
  marginPersen: number | null;
  tayang: boolean;
  sumber: string;
  terakhirSync: string;
}

const DEFAULT_TOKO = process.env.DEFAULT_TOKO_ID || 'a0a0a0a0-0000-0000-0000-000000000001';

const num = (v: any): number | null => (v === null || v === undefined ? null : Number(v));

function mapRow(row: any): SkuTokoListing {
  return {
    id: row.id,
    skuId: row.sku_id,
    tokoMpId: row.toko_mp_id,
    tokoNama: row.toko_nama || '',
    marketplace: row.marketplace || '',
    skuMp: row.sku_mp || '',
    skuIndukMp: row.sku_induk_mp || '',
    namaMp: row.nama_mp || '',
    urlProduk: row.url_produk || '',
    hargaReal: num(row.harga_real),
    hargaSetelahDiskon: num(row.harga_setelah_diskon),
    feePersen: Number(row.fee_persen || 0),
    feeNominal: Number(row.fee_nominal || 0),
    hppSnapshot: Number(row.hpp_snapshot || 0),
    laba: num(row.laba),
    marginPersen: num(row.margin_persen),
    tayang: row.tayang !== false,
    sumber: row.sumber || 'upload',
    terakhirSync: row.terakhir_sync ? new Date(row.terakhir_sync).toISOString() : '',
  };
}

const SELECT_SQL = `SELECT l.*, t.nama AS toko_nama, t.marketplace
  FROM sku_toko_listing l
  JOIN marketplace_toko t ON t.id = l.toko_mp_id`;

/** Semua listing milik satu SKU (untuk panel "Tayang di MP" di Master SKU). */
export async function getListingBySku(skuId: string, tokoId?: string): Promise<SkuTokoListing[]> {
  const { rows } = await query(
    `${SELECT_SQL} WHERE l.sku_id = $1 AND l.toko_id = $2 ORDER BY t.marketplace, t.nama`,
    [skuId, tokoId || DEFAULT_TOKO]
  );
  return rows.map(mapRow);
}

/** Semua listing milik satu toko marketplace. */
export async function getListingByToko(tokoMpId: string, tokoId?: string): Promise<SkuTokoListing[]> {
  const { rows } = await query(
    `${SELECT_SQL} WHERE l.toko_mp_id = $1 AND l.toko_id = $2 ORDER BY l.updated_at DESC`,
    [tokoMpId, tokoId || DEFAULT_TOKO]
  );
  return rows.map(mapRow);
}

export interface UpsertListingInput {
  skuId: string;
  tokoMpId: string;
  skuMp?: string;
  skuIndukMp?: string;
  namaMp?: string;
  urlProduk?: string;
  hargaReal: number;
  diskon?: number;
  feePersen?: number;
  feeNominal?: number;
  feeLain?: number;
  hpp?: number;
  targetMargin?: number;
  pajakPersen?: number;
  operasionalPersen?: number;
  tayang?: boolean;
  sumber?: string;
}

/**
 * Simpan/replace satu listing. Fee & laba dihitung ulang dari input
 * memakai `hitungListing` agar konsisten dengan tampilan UI.
 * Idempoten: (skuId, tokoMpId) unik di DB.
 */
export async function upsertListing(data: UpsertListingInput, tokoId?: string): Promise<SkuTokoListing> {
  const hit = hitungListing({
    hargaReal: data.hargaReal,
    diskon: data.diskon || 0,
    feePersen: data.feePersen || 0,
    feeNominal: data.feeNominal || 0,
    feeLain: data.feeLain || 0,
    hpp: data.hpp || 0,
    targetMargin: data.targetMargin || 0,
    pajakPersen: data.pajakPersen || 0,
    operasionalPersen: data.operasionalPersen || 0,
  });

  const { rows } = await query(
    `INSERT INTO sku_toko_listing
       (toko_id, sku_id, toko_mp_id, sku_mp, sku_induk_mp, nama_mp, url_produk,
        harga_real, harga_setelah_diskon, fee_persen, fee_nominal,
        hpp_snapshot, laba, margin_persen, tayang, sumber, terakhir_sync)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,NOW())
     ON CONFLICT (sku_id, toko_mp_id) DO UPDATE SET
       sku_mp = EXCLUDED.sku_mp,
       sku_induk_mp = EXCLUDED.sku_induk_mp,
       nama_mp = EXCLUDED.nama_mp,
       url_produk = EXCLUDED.url_produk,
       harga_real = EXCLUDED.harga_real,
       harga_setelah_diskon = EXCLUDED.harga_setelah_diskon,
       fee_persen = EXCLUDED.fee_persen,
       fee_nominal = EXCLUDED.fee_nominal,
       hpp_snapshot = EXCLUDED.hpp_snapshot,
       laba = EXCLUDED.laba,
       margin_persen = EXCLUDED.margin_persen,
       tayang = EXCLUDED.tayang,
       sumber = EXCLUDED.sumber,
       terakhir_sync = NOW(),
       updated_at = NOW()
     RETURNING *`,
    [
      tokoId || DEFAULT_TOKO, data.skuId, data.tokoMpId,
      data.skuMp || '', data.skuIndukMp || '', data.namaMp || '', data.urlProduk || '',
      // fee_persen = total persen (marketplace + biaya lain)
      // fee_nominal = TOTAL fee rupiah (potongan persen + biaya tetap) — kompatibel data lama
      // hpp_snapshot = HPP EFEKTIF (sudah termasuk pajak) supaya laba konsisten
      data.hargaReal, hit.hargaSetelahDiskon, hit.feePersen, hit.feeTotal,
      hit.hppEfektif, hit.laba, hit.marginPersen,
      data.tayang !== false, data.sumber || 'upload',
    ]
  );

  // Baris RETURNING belum membawa join marketplace_toko; ambil ulang agar lengkap.
  const saved = await getListingBySku(data.skuId, tokoId);
  const match = saved.find(l => l.id === rows[0].id);
  return match || mapRow(rows[0]);
}

/** Semua listing milik toko ini, dikelompokkan per SKU (untuk tabel Master SKU). */
export async function getListingRingkas(tokoId?: string): Promise<Array<{
  skuId: string;
  tokoNama: string;
  marketplace: string;
  hargaReal: number | null;
  laba: number | null;
  marginPersen: number | null;
  tayang: boolean;
}>> {
  const { rows } = await query(
    `SELECT l.sku_id, t.nama AS toko_nama, t.marketplace,
            l.harga_real, l.laba, l.margin_persen, l.tayang
       FROM sku_toko_listing l
       JOIN marketplace_toko t ON t.id = l.toko_mp_id
      WHERE l.toko_id = $1
      ORDER BY l.sku_id, t.marketplace, t.nama`,
    [tokoId || DEFAULT_TOKO]
  );
  return rows.map(r => ({
    skuId: r.sku_id,
    tokoNama: r.toko_nama || '',
    marketplace: r.marketplace || '',
    hargaReal: num(r.harga_real),
    laba: num(r.laba),
    marginPersen: num(r.margin_persen),
    tayang: r.tayang !== false,
  }));
}

/** Hapus satu listing (mis. SKU tidak lagi tayang di toko itu). */
export async function deleteListing(id: string, tokoId?: string): Promise<boolean> {
  const { rowCount } = await query(
    'DELETE FROM sku_toko_listing WHERE id = $1 AND toko_id = $2',
    [id, tokoId || DEFAULT_TOKO]
  );
  return (rowCount || 0) > 0;
}
