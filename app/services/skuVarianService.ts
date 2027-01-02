import { query, queryRow } from '@/lib/db';
import {
  hitungHppVarian, hashKomponenVarian, rekomendasiSemuaTokoVarian,
  susunSkuVarian,
} from '@/app/lib/skuVarian';
import { getMarketplaceToko } from './marketplaceTokoService';

const DEFAULT_TOKO = process.env.DEFAULT_TOKO_ID || 'a0a0a0a0-0000-0000-0000-000000000001';

/** Tipe komponen pada SKU Varian (bebas di kolom sku_komponen.tipe). */
export type TipeKomponenVarian = 'sku' | 'bahan_manual' | 'jasa' | 'packaging';

export interface KomponenVarian {
  id: string;
  skuVarianId: string;
  tipe: TipeKomponenVarian;
  /** Kode SKU penyusun (bila tipe = 'sku'). */
  komponenSkuId: string | null;
  komponenSku: string;
  komponenNama: string;
  namaBebas: string;
  /** Nama tampil: dari master bila ada, selain itu nama_bebas. */
  nama: string;
  qty: number;
  hargaSatuan: number;
  subtotal: number;
  satuan: string;
  urutan: number;
}

/* ── Peta tipe DB <-> tipe UI ────────────────────────────────────────────────
 * sku_komponen.tipe menyimpan nilai bebas. Untuk SKU Varian kita simpan:
 *   'sku'          = komponen SKU penyusun (mengacu ke sku_master lain)
 *   'packaging'    = kardus/lakban/bubble wrap
 *   'jasa'         = biaya jasa
 *   'bahan_manual' = bahan bebas
 * Tipe lama ('bahan_master') diperlakukan sebagai 'sku' saat dibaca. */

const SELECT_KOMPONEN = `SELECT k.*,
       sm.sku  AS komponen_sku,
       sm.nama AS komponen_nama
  FROM sku_komponen k
  LEFT JOIN sku_master sm ON sm.id = k.komponen_sku_id`;

function mapTipeDb(tipe: string | null | undefined): TipeKomponenVarian {
  const t = String(tipe || '').toLowerCase();
  if (t === 'sku' || t === 'bahan_master') return 'sku';
  if (t === 'jasa') return 'jasa';
  if (t === 'packaging') return 'packaging';
  return 'bahan_manual';
}

/** Tipe grup yang disimpan ke DB (bahan_master tetap disimpan apa adanya). */
function mapTipeDbSimpan(tipe: TipeKomponenVarian): string {
  if (tipe === 'sku') return 'sku';
  return tipe;
}

function mapKomponenVarian(r: any): KomponenVarian {
  const tipe = mapTipeDb(r.tipe);
  const qty = Number(r.qty || 0);
  const hargaSatuan = Number(r.harga_satuan || 0);
  const namaMaster = r.komponen_nama || '';
  const namaBebas = r.nama_bebas || '';
  return {
    id: r.id,
    skuVarianId: r.sku_olahan_id,
    tipe,
    komponenSkuId: r.komponen_sku_id || null,
    komponenSku: r.komponen_sku || '',
    komponenNama: namaMaster,
    namaBebas,
    nama: tipe === 'sku' ? namaMaster : namaBebas,
    qty,
    hargaSatuan,
    subtotal: Math.round(qty * hargaSatuan),
    satuan: r.satuan || 'pcs',
    urutan: Number(r.urutan || 0),
  };
}

/** Ambil semua komponen milik satu SKU Varian, terurut. */
export async function getKomponenVarian(skuVarianId: string, tokoId?: string): Promise<KomponenVarian[]> {
  const { rows } = await query(
    `${SELECT_KOMPONEN} WHERE k.toko_id = $1 AND k.sku_olahan_id = $2 ORDER BY k.urutan, k.created_at`,
    [tokoId || DEFAULT_TOKO, skuVarianId]
  );
  return rows.map(mapKomponenVarian);
}

/**
 * Sinkronkan harga komponen bertipe 'sku' (SKU penyusun) dengan harga beli
 * terbaru dari sku_master, agar HPP varian selalu segar.
 */
export async function segarkanHargaKomponenVarian(skuVarianId: string, tokoId?: string): Promise<number> {
  const { rowCount } = await query(
    `UPDATE sku_komponen k
        SET harga_satuan = sm.harga_beli_baru, updated_at = NOW()
       FROM sku_master sm
      WHERE k.komponen_sku_id = sm.id
        AND k.toko_id = $1
        AND k.sku_olahan_id = $2
        AND k.tipe IN ('sku', 'bahan_master')
        AND sm.harga_beli_baru > 0
        AND k.harga_satuan <> sm.harga_beli_baru`,
    [tokoId || DEFAULT_TOKO, skuVarianId]
  );
  return rowCount || 0;
}

/* ── Simpan komponen SKU Varian ──────────────────────────────────────────── */

export interface InputKomponenVarian {
  tipe: TipeKomponenVarian;
  komponenSkuId?: string | null;
  namaBebas?: string;
  qty?: number;
  hargaSatuan?: number;
  satuan?: string;
  urutan?: number;
}

export interface HasilSimpanVarian {
  komponen: KomponenVarian[];
  totalHpp: number;
  hash: string;
  defaultSkuVarian: string;
  valid: boolean;
  alasan: string[];
}

/**
 * Ganti seluruh komponen satu SKU Varian (hapus lalu insert ulang).
 * Sekaligus hitung HPP varian + hash lalu simpan snapshot ke sku_master
 * (hpp_varian, varian_hash, sku_varian = TRUE).
 *
 * Bila `skuVarianId` kosong, komponen tidak disimpan (hanya hitung) — dipakai
 * preview sebelum SKU dibuat.
 */
export async function gantiKomponenVarian(
  skuVarianId: string,
  daftar: InputKomponenVarian[],
  tokoId?: string
): Promise<HasilSimpanVarian> {
  const owner = tokoId || DEFAULT_TOKO;
  const list = Array.isArray(daftar) ? daftar : [];

  if (skuVarianId) {
    await query(
      'DELETE FROM sku_komponen WHERE toko_id = $1 AND sku_olahan_id = $2',
      [owner, skuVarianId]
    );
  }

  let urutan = 0;
  const kodeKomponenSku: string[] = [];
  for (const k of list) {
    const tipe: TipeKomponenVarian = (['sku', 'bahan_manual', 'jasa', 'packaging'].includes(k.tipe)
      ? k.tipe : 'bahan_manual') as TipeKomponenVarian;
    const qty = tipe === 'jasa' ? 1 : Math.max(0, Number(k.qty) || 0);
    const harga = Math.max(0, Number(k.hargaSatuan) || 0);
    if (harga <= 0) continue;

    if (tipe === 'sku' && k.komponenSkuId) {
      // Catat kode SKU penyusun untuk menyusun kode SKU Varian kanonik.
      const { rows: cek } = await query(
        'SELECT sku FROM sku_master WHERE id = $1 AND toko_id = $2',
        [k.komponenSkuId, owner]
      );
      if (cek[0]?.sku) kodeKomponenSku.push(String(cek[0].sku));
    }

    if (skuVarianId) {
      await query(
        `INSERT INTO sku_komponen
           (toko_id, sku_olahan_id, tipe, komponen_sku_id, nama_bebas, qty, harga_satuan, satuan, urutan)
         VALUES ($1::uuid,$2::uuid,$3,$4::uuid,$5,$6::numeric,$7::numeric,$8,$9::int)`,
        [
          owner,
          skuVarianId,
          mapTipeDbSimpan(tipe),
          tipe === 'sku' ? (k.komponenSkuId || null) : null,
          tipe === 'sku' ? null : (k.namaBebas || ''),
          qty,
          harga,
          k.satuan || 'pcs',
          urutan++,
        ]
      );
    } else {
      urutan++;
    }
  }

  const komponen = skuVarianId ? await getKomponenVarian(skuVarianId, owner) : [];
  const untukHitung = komponen.length > 0
    ? komponen.map(k => ({
        tipe: k.tipe,
        komponenSkuId: k.komponenSkuId,
        nama: k.nama,
        qty: k.qty,
        hargaSatuan: k.hargaSatuan,
      }))
    : list.filter(k => Number(k.hargaSatuan) > 0).map(k => ({
        tipe: k.tipe,
        komponenSkuId: k.komponenSkuId || null,
        nama: k.namaBebas || '',
        qty: k.tipe === 'jasa' ? 1 : Number(k.qty) || 0,
        hargaSatuan: Number(k.hargaSatuan) || 0,
      }));

  const hit = hitungHppVarian(untukHitung);
  const hash = hashKomponenVarian(untukHitung);
  const defaultSkuVarian = susunSkuVarian(kodeKomponenSku);

  if (skuVarianId) {
    await query(
      `UPDATE sku_master
          SET sku_varian = TRUE, hpp_varian = $1, varian_hash = $2, updated_at = NOW()
        WHERE id = $3 AND toko_id = $4`,
      [hit.totalHpp, hash, skuVarianId, owner]
    );
  }

  return { komponen, totalHpp: hit.totalHpp, hash, defaultSkuVarian, valid: hit.valid, alasan: hit.alasan };
}


/* ── Rekomendasi harga per toko + perbandingan lama vs baru ────────────────── */

export interface RekomendasiVarianToko {
  tokoId: string;
  tokoNama: string;
  marketplace: string;
  feePersen: number;
  feeNominal: number;
  pajakPersen: number;
  operasionalPersen: number;
  targetMargin: number;
  hargaJual: number | null;
  hargaLama: number | null;
  selisihRp: number | null;
  selisihPersen: number | null;
  arah: 'naik' | 'turun' | 'tidak-berubah';
  labaBersihBaru: number | null;
  marginBersihBaru: number | null;
  labaLama: number | null;
  marginLama: number | null;
  valid: boolean;
}

export interface RekomendasiVarianHasil {
  totalHpp: number;
  hargaLama: number;
  toko: RekomendasiVarianToko[];
}

/**
 * Rekomendasi harga jual SKU Varian untuk SEMUA toko marketplace,
 * dibandingkan dengan harga jual lama SKU ini.
 *
 * @param totalHpp    HPP SKU Varian (0 = ambil dari komponen tersimpan)
 * @param skuVarianId id SKU (dipakai mengambil hargaLama & HPP bila totalHpp 0)
 */
export async function rekomendasiVarian(
  totalHpp: number,
  skuVarianId: string | null,
  tokoId?: string
): Promise<RekomendasiVarianHasil> {
  const owner = tokoId || DEFAULT_TOKO;

  let hargaLama = 0;
  let hpp = Number(totalHpp) || 0;
  if (skuVarianId) {
    const row = await queryRow(
      `SELECT COALESCE(harga_jual_lama, 0) AS harga_jual_lama,
              COALESCE(harga_jual, 0) AS harga_jual,
              COALESCE(hpp_varian, 0) AS hpp_varian
         FROM sku_master WHERE id = $1 AND toko_id = $2`,
      [skuVarianId, owner]
    );
    if (row) {
      hargaLama = Number(row.harga_jual_lama) > 0 ? Number(row.harga_jual_lama) : Number(row.harga_jual) || 0;
      if (hpp <= 0) hpp = Number(row.hpp_varian) || 0;
    }
  }

  const daftarToko = await getMarketplaceToko(owner);
  const toko = (rekomendasiSemuaTokoVarian(hpp, daftarToko, hargaLama) as Array<Record<string, any>>).map(r => {
    const konfig = daftarToko.find(t => t.id === r.tokoId);
    return {
      tokoId: r.tokoId,
      tokoNama: r.tokoNama,
      marketplace: r.marketplace,
      feePersen: Number(r.feePersen) || 0,
      feeNominal: Number(r.feeTotal) || 0,
      pajakPersen: Number(konfig?.pajakPersen) || 0,
      operasionalPersen: Number(konfig?.operasionalPersen) || 0,
      targetMargin: Number(r.targetMargin) || 0,
      hargaJual: r.hargaJual,
      hargaLama: r.hargaLama,
      selisihRp: r.selisihRp,
      selisihPersen: r.selisihPersen,
      arah: r.arah as 'naik' | 'turun' | 'tidak-berubah',
      labaBersihBaru: r.labaBersihBaru,
      marginBersihBaru: r.marginBersihBaru,
      labaLama: r.labaLama,
      marginLama: r.marginLama,
      valid: r.valid,
    };
  });

  return { totalHpp: hpp, hargaLama, toko };
}

/**
 * Auto-tayang SKU Varian ke semua toko MP dengan harga rekomendasi per toko.
 * Bila `hargaJualBaru` diisi, harga itu dipakai seragam (override).
 */
export async function autoTayangVarian(
  skuId: string,
  data: { totalHpp: number; hargaJualBaru?: number },
  tokoId?: string
): Promise<number> {
  const owner = tokoId || DEFAULT_TOKO;
  const totalHpp = Number(data.totalHpp) || 0;
  const override = Number(data.hargaJualBaru) || 0;

  const sm = await queryRow('SELECT COALESCE(hpp_varian,0) AS hpp FROM sku_master WHERE id = $1 AND toko_id = $2', [skuId, owner]);
  const hpp = totalHpp > 0 ? totalHpp : Number(sm?.hpp) || 0;

  const daftarToko = await getMarketplaceToko(owner);
  const rekom = rekomendasiSemuaTokoVarian(hpp, daftarToko, 0) as Array<Record<string, any>>;

  const { upsertListing } = await import('./skuTokoListingService');
  let ditayangkan = 0;
  for (const r of rekom) {
    const harga = override > 0 ? override : (Number(r.hargaJual) || 0);
    if (harga <= 0) continue;
    const t = daftarToko.find(x => x.id === r.tokoId);
    if (!t) continue;
    await upsertListing({
      skuId,
      tokoMpId: String(r.tokoId),
      hargaReal: harga,
      feePersen: (t.persenFee || 0) + (t.feeLain || 0),
      feeNominal: t.feeNominal || 0,
      hpp,
      targetMargin: t.targetMargin || 0,
      pajakPersen: t.pajakPersen || 0,
      operasionalPersen: t.operasionalPersen || 0,
      tayang: true,
      sumber: 'manual',
    }, owner);
    ditayangkan++;
  }
  return ditayangkan;
}


/* ── Daftar & badge SKU Varian ───────────────────────────────────────────── */

export interface RingkasVarian {
  id: string;
  sku: string;
  nama: string;
  kategori: string;
  satuan: string;
  hargaJual: number;
  hargaLama: number;
  hppVarian: number;
  jumlahKomponen: number;
  perluTinjau: boolean;
  stok: number;
  aktif: number;
  parentSku: string;
  tipeStok: 'share' | 'mandiri';
}

/** Daftar semua SKU Varian (sku_varian = TRUE) beserta ringkasan HPP & harga. */
export async function getDaftarVarian(tokoId?: string): Promise<RingkasVarian[]> {
  const owner = tokoId || DEFAULT_TOKO;

  // Segarkan harga komponen 'sku' dari sku_master supaya hash bisa dibandingkan.
  await query(
    `UPDATE sku_komponen k
        SET harga_satuan = sm.harga_beli_baru, updated_at = NOW()
       FROM sku_master sm
      WHERE k.komponen_sku_id = sm.id
        AND k.toko_id = $1
        AND k.tipe IN ('sku', 'bahan_master')
        AND sm.harga_beli_baru > 0
        AND k.harga_satuan <> sm.harga_beli_baru`,
    [owner]
  );

  const { rows } = await query(
    `SELECT sm.id, sm.sku, sm.nama, sm.kategori, sm.satuan,
            sm.harga_jual, sm.harga_jual_lama, sm.hpp_varian, sm.stok, sm.aktif,
            sm.varian_hash, COALESCE(sm.parent_sku,'') AS parent_sku, sm.tipe_stok,
            (SELECT COUNT(*)::int FROM sku_komponen k WHERE k.sku_olahan_id = sm.id) AS jumlah_komponen
       FROM sku_master sm
      WHERE sm.toko_id = $1 AND sm.sku_varian = TRUE
      ORDER BY sm.nama`,
    [owner]
  );

  // Hash komponen terkini dipakai mendeteksi harga bahan yang berubah sejak HPP dihitung.
  const hashTerkini = new Map<string, string>();
  if (rows.length > 0) {
    const { rows: komp } = await query(
      `SELECT k.sku_olahan_id, k.tipe, k.komponen_sku_id, k.nama_bebas, k.qty, k.harga_satuan,
              sm.nama AS komponen_nama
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
        tipe: mapTipeDb(k.tipe),
        komponenSkuId: k.komponen_sku_id,
        nama: (k.tipe === 'sku' || k.tipe === 'bahan_master') ? (k.komponen_nama || '') : (k.nama_bebas || ''),
        qty: Number(k.qty || 0),
        hargaSatuan: Number(k.harga_satuan || 0),
      });
      perSku.set(k.sku_olahan_id, list);
    }
    for (const [id, list] of perSku) hashTerkini.set(id, hashKomponenVarian(list));
  }

  return rows.map(r => {
    const hpp = Number(r.hpp_varian || 0);
    const hashLama = String(r.varian_hash || '');
    const hashBaru = hashTerkini.get(r.id) || '';
    const berubah = hpp > 0 && hashLama !== '' && hashBaru !== '' && hashLama !== hashBaru;
    return {
      id: r.id,
      sku: r.sku,
      nama: r.nama,
      kategori: r.kategori || '',
      satuan: r.satuan || 'pcs',
      hargaJual: Number(r.harga_jual || 0),
      hargaLama: Number(r.harga_jual_lama || 0),
      hppVarian: hpp,
      jumlahKomponen: Number(r.jumlah_komponen || 0),
      perluTinjau: berubah,
      stok: Number(r.stok || 0),
      aktif: Number(r.aktif || 0),
      parentSku: r.parent_sku || '',
      tipeStok: (r.tipe_stok === 'share' ? 'share' : 'mandiri') as 'share' | 'mandiri',
    };
  });
}


/**
 * Simpan hasil SKU Varian ke SKU: set badge sku_varian, snapshot harga jual lama,
 * harga jual baru (rekomendasi), dan (opsional) terapkan:
 *   - `terapkanHargaJual` → harga baru dipakai sebagai harga_jual (master)
 *   - `terapkanHpp`       → HPP varian presisi dipakai sebagai harga_beli_baru (Harga Modal)
 *
 * `tokoId` = toko pemilik SKU (bukan marketplace).
 */
export async function simpanHasilVarian(
  skuId: string,
  data: { hargaJualBaru?: number; terapkanHargaJual?: boolean; hppVarian?: number; terapkanHpp?: boolean },
  tokoId?: string
): Promise<{ ok: boolean; hargaLama: number; hargaJual: number; hargaBeli: number } | null> {
  const owner = tokoId || DEFAULT_TOKO;
  const row = await queryRow(
    'SELECT COALESCE(harga_jual, 0) AS harga_jual, COALESCE(harga_beli_baru, 0) AS harga_beli_baru FROM sku_master WHERE id = $1 AND toko_id = $2',
    [skuId, owner]
  );
  if (!row) return null;

  const hargaSekarang = Number(row.harga_jual || 0);
  const hargaBeliSekarang = Number(row.harga_beli_baru || 0);
  const hargaBaru = Math.max(0, Number(data.hargaJualBaru) || 0);
  const terapkanJual = data.terapkanHargaJual === true && hargaBaru > 0;
  const hpp = Math.max(0, Number(data.hppVarian) || 0);
  const terapkanHpp = data.terapkanHpp !== false && hpp > 0; // default: terapkan bila HPP ada

  await query(
    `UPDATE sku_master
        SET sku_varian = TRUE,
            harga_jual_lama = CASE WHEN harga_jual_lama IS NULL OR harga_jual_lama = 0 THEN $1::numeric ELSE harga_jual_lama END,
            harga_jual_baru = $2::numeric,
            harga_jual = CASE WHEN $3::boolean THEN $2::numeric ELSE harga_jual END,
            harga_beli_baru = CASE WHEN $6::boolean THEN $7::numeric ELSE harga_beli_baru END,
            updated_at = NOW()
      WHERE id = $4::uuid AND toko_id = $5::uuid`,
    [hargaSekarang, hargaBaru, terapkanJual, skuId, owner, terapkanHpp, hpp]
  );

  return {
    ok: true,
    hargaLama: hargaSekarang,
    hargaJual: terapkanJual ? hargaBaru : hargaSekarang,
    hargaBeli: terapkanHpp ? hpp : hargaBeliSekarang,
  };
}

/**
 * Daftar SKU existing yang memenuhi syarat dijadikan SKU Varian:
 *   - bertipe_stok 'share' ATAU sudah berlabel sku_varian ATAU kodenya memuat '+'.
 * Dipakai form "Pilih SKU Existing" pada editor SKU Varian.
 */
export async function getSkuShareExisting(tokoId?: string): Promise<Array<{
  id: string; sku: string; nama: string; kategori: string;
  tipeStok: string; parentSku: string; skuVarian: boolean; hargaJual: number; hargaBaru: number;
}>> {
  const owner = tokoId || DEFAULT_TOKO;
  const { rows } = await query(
    `SELECT id, sku, nama, kategori, tipe_stok, COALESCE(parent_sku,'') AS parent_sku,
            COALESCE(sku_varian, FALSE) AS sku_varian,
            COALESCE(harga_jual, 0) AS harga_jual, COALESCE(harga_beli_baru, 0) AS harga_beli_baru
       FROM sku_master
      WHERE toko_id = $1
        AND (tipe_stok = 'share' OR COALESCE(sku_varian, FALSE) = TRUE OR sku LIKE '%+%')
      ORDER BY nama`,
    [owner]
  );
  return rows.map(r => ({
    id: r.id,
    sku: r.sku,
    nama: r.nama,
    kategori: r.kategori || '',
    tipeStok: r.tipe_stok || 'mandiri',
    parentSku: r.parent_sku || '',
    skuVarian: !!r.sku_varian,
    hargaJual: Number(r.harga_jual || 0),
    hargaBaru: Number(r.harga_beli_baru || 0),
  }));
}

