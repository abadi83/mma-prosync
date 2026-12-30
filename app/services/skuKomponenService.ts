import { query, queryRow } from '@/lib/db';
import { hitungHppProduksi, hashKomponen, rekomendasiHargaProduksi } from '@/app/lib/skuProduksi';
import { getMarketplaceToko } from './marketplaceTokoService';

const DEFAULT_TOKO = process.env.DEFAULT_TOKO_ID || 'a0a0a0a0-0000-0000-0000-000000000001';

export type TipeKomponen = 'bahan_master' | 'bahan_manual' | 'jasa';

export interface Komponen {
  id: string;
  skuOlahanId: string;
  tipe: TipeKomponen;
  komponenSkuId: string | null;
  /** SKU & nama bahan dari master (bila tipe bahan_master). */
  komponenSku: string;
  komponenNama: string;
  namaBebas: string;
  /** Nama yang ditampilkan: dari master bila ada, selain itu nama_bebas. */
  nama: string;
  qty: number;
  hargaSatuan: number;
  subtotal: number;
  satuan: string;
  urutan: number;
  catatan: string;
}

const SELECT_KOMPONEN = `SELECT k.*,
       sm.sku  AS komponen_sku,
       sm.nama AS komponen_nama
  FROM sku_komponen k
  LEFT JOIN sku_master sm ON sm.id = k.komponen_sku_id`;

function mapKomponen(r: any): Komponen {
  const tipe: TipeKomponen = ['bahan_master', 'bahan_manual', 'jasa'].includes(r.tipe) ? r.tipe : 'bahan_manual';
  const qty = Number(r.qty || 0);
  const hargaSatuan = Number(r.harga_satuan || 0);
  const namaMaster = r.komponen_nama || '';
  const namaBebas = r.nama_bebas || '';
  return {
    id: r.id,
    skuOlahanId: r.sku_olahan_id,
    tipe,
    komponenSkuId: r.komponen_sku_id || null,
    komponenSku: r.komponen_sku || '',
    komponenNama: namaMaster,
    namaBebas,
    nama: tipe === 'bahan_master' ? namaMaster : namaBebas,
    qty,
    hargaSatuan,
    subtotal: Math.round(qty * hargaSatuan),
    satuan: r.satuan || 'pcs',
    urutan: Number(r.urutan || 0),
    catatan: r.catatan || '',
  };
}

/** Ambil semua komponen milik satu SKU produksi, terurut. */
export async function getKomponenBySku(skuOlahanId: string, tokoId?: string): Promise<Komponen[]> {
  const { rows } = await query(
    `${SELECT_KOMPONEN} WHERE k.toko_id = $1 AND k.sku_olahan_id = $2 ORDER BY k.urutan, k.created_at`,
    [tokoId || DEFAULT_TOKO, skuOlahanId]
  );
  return rows.map(mapKomponen);
}

/**
 * Sinkronkan harga_satuan komponen bertipe bahan_master dengan harga beli
 * terbaru dari sku_master, agar harga selalu segar.
 */
export async function segarkanHargaMaster(skuOlahanId: string, tokoId?: string): Promise<number> {
  const { rowCount } = await query(
    `UPDATE sku_komponen k
        SET harga_satuan = sm.harga_beli_baru, updated_at = NOW()
       FROM sku_master sm
      WHERE k.komponen_sku_id = sm.id
        AND k.toko_id = $1
        AND k.sku_olahan_id = $2
        AND k.tipe = 'bahan_master'
        AND sm.harga_beli_baru > 0
        AND k.harga_satuan <> sm.harga_beli_baru`,
    [tokoId || DEFAULT_TOKO, skuOlahanId]
  );
  return rowCount || 0;
}

/* ── Simpan komponen ─────────────────────────────────────────────────────── */

export interface InputKomponen {
  tipe: TipeKomponen;
  komponenSkuId?: string | null;
  namaBebas?: string;
  qty?: number;
  hargaSatuan?: number;
  satuan?: string;
  urutan?: number;
  catatan?: string;
}

function keInputHitung(k: Komponen) {
  return {
    tipe: k.tipe,
    komponenSkuId: k.komponenSkuId,
    nama: k.nama,
    qty: k.qty,
    hargaSatuan: k.hargaSatuan,
  };
}

export interface HasilSimpanKomponen {
  komponen: Komponen[];
  totalHpp: number;
  hash: string;
  valid: boolean;
  alasan: string[];
}

/**
 * Ganti seluruh komponen satu SKU produksi (hapus lalu insert ulang).
 * Sekaligus hitung HPP produksi + hash lalu simpan ke sku_master.
 * Baris tanpa harga dilewati (dianggap belum diisi).
 */
export async function gantiKomponen(
  skuOlahanId: string,
  daftar: InputKomponen[],
  tokoId?: string
): Promise<HasilSimpanKomponen> {
  const owner = tokoId || DEFAULT_TOKO;
  const list = Array.isArray(daftar) ? daftar : [];

  await query(
    'DELETE FROM sku_komponen WHERE toko_id = $1 AND sku_olahan_id = $2',
    [owner, skuOlahanId]
  );

  let urutan = 0;
  for (const k of list) {
    const tipe: TipeKomponen = ['bahan_master', 'bahan_manual', 'jasa'].includes(k.tipe) ? k.tipe : 'bahan_manual';
    const qty = tipe === 'jasa' ? 1 : Math.max(0, Number(k.qty) || 0);
    const harga = Math.max(0, Number(k.hargaSatuan) || 0);
    if (harga <= 0) continue;

    await query(
      `INSERT INTO sku_komponen
         (toko_id, sku_olahan_id, tipe, komponen_sku_id, nama_bebas, qty, harga_satuan, satuan, urutan, catatan)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        owner,
        skuOlahanId,
        tipe,
        tipe === 'bahan_master' ? (k.komponenSkuId || null) : null,
        tipe === 'jasa' || tipe === 'bahan_manual' ? (k.namaBebas || '') : null,
        qty,
        harga,
        k.satuan || 'pcs',
        urutan++,
        k.catatan || '',
      ]
    );
  }

  const komponen = await getKomponenBySku(skuOlahanId, owner);
  const untukHitung = komponen.map(keInputHitung);
  const hit = hitungHppProduksi(untukHitung);
  const hash = hashKomponen(untukHitung);

  await query(
    `UPDATE sku_master
        SET sku_produksi = TRUE, hpp_produksi = $1, komponen_hash = $2, updated_at = NOW()
      WHERE id = $3 AND toko_id = $4`,
    [hit.totalHpp, hash, skuOlahanId, owner]
  );

  return { komponen, totalHpp: hit.totalHpp, hash, valid: hit.valid, alasan: hit.alasan };
}


/* ── Rekomendasi harga per toko ──────────────────────────────────────────── */

export interface RekomendasiToko {
  tokoMpId: string;
  marketplace: string;
  tokoNama: string;
  feePersen: number;
  feeLain: number;
  feeNominal: number;
  pajakPersen: number;
  operasionalPersen: number;
  diskonPersen: number;
  targetMargin: number;
  hargaJual: number | null;
  laba: number | null;
  margin: number | null;
  valid: boolean;
}

/** Hitung rekomendasi harga jual dari HPP produksi untuk SETIAP toko marketplace. */
export async function rekomendasiSemuaToko(totalHpp: number, tokoId?: string): Promise<RekomendasiToko[]> {
  const daftar = await getMarketplaceToko(tokoId);
  return daftar.map(t => {
    const r = rekomendasiHargaProduksi(totalHpp, {
      feePersen: t.persenFee || 0,
      feeLain: t.feeLain || 0,
      feeNominal: t.feeNominal || 0,
      pajakPersen: t.pajakPersen || 0,
      operasionalPersen: t.operasionalPersen || 0,
      diskonPersen: 0,
      targetMargin: t.targetMargin || 0,
    });
    return {
      tokoMpId: t.id,
      marketplace: t.marketplace,
      tokoNama: t.nama,
      feePersen: t.persenFee || 0,
      feeLain: t.feeLain || 0,
      feeNominal: t.feeNominal || 0,
      pajakPersen: t.pajakPersen || 0,
      operasionalPersen: t.operasionalPersen || 0,
      diskonPersen: 0,
      targetMargin: t.targetMargin || 0,
      hargaJual: r.hargaJual,
      laba: r.laba,
      margin: r.margin,
      valid: r.valid,
    };
  });
}

/* ── Daftar & penerapan HPP ──────────────────────────────────────────────── */

export interface RingkasSkuProduksi {
  id: string;
  sku: string;
  nama: string;
  kategori: string;
  satuan: string;
  hargaBeli: number;
  hppProduksi: number;
  hargaJual: number;
  jumlahKomponen: number;
  perluTinjau: boolean;
  stok: number;
  aktif: number;
}

/** Daftar semua SKU produksi beserta ringkasan HPP & harga jual. */
export async function getDaftarSkuProduksi(tokoId?: string): Promise<RingkasSkuProduksi[]> {
  const owner = tokoId || DEFAULT_TOKO;

  // Segarkan dulu harga bahan_master dari sku_master supaya hash bisa dibandingkan
  // dengan harga terkini (perubahan harga bahan = HPP produksi perlu ditinjau).
  await query(
    `UPDATE sku_komponen k
        SET harga_satuan = sm.harga_beli_baru, updated_at = NOW()
       FROM sku_master sm
      WHERE k.komponen_sku_id = sm.id
        AND k.toko_id = $1
        AND k.tipe = 'bahan_master'
        AND sm.harga_beli_baru > 0
        AND k.harga_satuan <> sm.harga_beli_baru`,
    [owner]
  );

  const { rows } = await query(
    `SELECT sm.id, sm.sku, sm.nama, sm.kategori, sm.satuan,
            sm.harga_beli_baru, sm.hpp_produksi, sm.harga_jual, sm.stok, sm.aktif, sm.komponen_hash,
            (SELECT COUNT(*)::int FROM sku_komponen k WHERE k.sku_olahan_id = sm.id) AS jumlah_komponen
       FROM sku_master sm
      WHERE sm.toko_id = $1 AND sm.sku_produksi = TRUE
      ORDER BY sm.nama`,
    [owner]
  );

  // Hash komponen TERKINI dipakai mendeteksi harga bahan yang berubah sejak HPP dihitung.
  const hashTerkini = new Map<string, string>();
  if (rows.length > 0) {
    const { rows: komp } = await query(
      `SELECT k.sku_olahan_id, k.tipe, k.komponen_sku_id, k.nama_bebas, k.qty, k.harga_satuan,
              sm.nama AS komponen_nama, sm.sku AS komponen_sku
         FROM sku_komponen k
         LEFT JOIN sku_master sm ON sm.id = k.komponen_sku_id
        WHERE k.toko_id = $1
          AND k.sku_olahan_id = ANY($2::uuid[])`,
      [owner, rows.map(r => r.id)]
    );

    const perSku = new Map<string, any[]>();
    for (const k of komp) {
      const list = perSku.get(k.sku_olahan_id) || [];
      list.push({
        tipe: k.tipe,
        komponenSkuId: k.komponen_sku_id,
        nama: k.tipe === 'bahan_master' ? (k.komponen_nama || '') : (k.nama_bebas || ''),
        qty: Number(k.qty || 0),
        hargaSatuan: Number(k.harga_satuan || 0),
      });
      perSku.set(k.sku_olahan_id, list);
    }
    for (const [id, list] of perSku) hashTerkini.set(id, hashKomponen(list));
  }

  return rows.map(r => {
    const hpp = Number(r.hpp_produksi || 0);
    const hargaBeli = Number(r.harga_beli_baru || 0);
    const hashLama = String(r.komponen_hash || '');
    const hashBaru = hashTerkini.get(r.id) || '';
    // Ditinjau bila harga/qty bahan berubah sejak HPP dihitung (hash berbeda).
    const berubah = hpp > 0 && hashLama !== '' && hashBaru !== '' && hashLama !== hashBaru;
    return {
      id: r.id,
      sku: r.sku,
      nama: r.nama,
      kategori: r.kategori || '',
      satuan: r.satuan || 'pcs',
      hargaBeli,
      hppProduksi: hpp,
      hargaJual: Number(r.harga_jual || 0),
      jumlahKomponen: Number(r.jumlah_komponen || 0),
      perluTinjau: berubah,
      stok: Number(r.stok || 0),
      aktif: Number(r.aktif || 0),
    };
  });
}

/** Terapkan HPP produksi ke harga_beli_baru (dipakai hitungan harga sistem). */
export async function terapkanHppProduksi(skuId: string, tokoId?: string): Promise<boolean> {
  const row = await queryRow(
    'SELECT hpp_produksi FROM sku_master WHERE id = $1 AND toko_id = $2',
    [skuId, tokoId || DEFAULT_TOKO]
  );
  if (!row) return false;
  const hpp = Number(row.hpp_produksi || 0);
  if (hpp <= 0) return false;
  await query(
    'UPDATE sku_master SET harga_beli_baru = $1, updated_at = NOW() WHERE id = $2 AND toko_id = $3',
    [Math.round(hpp), skuId, tokoId || DEFAULT_TOKO]
  );
  return true;
}

/** Terapkan harga jual hasil rekomendasi ke sku_master.harga_jual. */
export async function terapkanHargaJual(skuId: string, hargaJual: number, tokoId?: string): Promise<boolean> {
  const harga = Math.round(Number(hargaJual) || 0);
  if (harga <= 0) return false;
  const { rowCount } = await query(
    'UPDATE sku_master SET harga_jual = $1, updated_at = NOW() WHERE id = $2 AND toko_id = $3',
    [harga, skuId, tokoId || DEFAULT_TOKO]
  );
  return (rowCount || 0) > 0;
}

