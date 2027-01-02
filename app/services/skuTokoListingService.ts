import { query, queryRow } from '@/lib/db';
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
  /** Harga manual yang ditetapkan user (null = ikut upload). */
  hargaManual: number | null;
  diskonPersen: number;
  diskonNominal: number;
  /** 'upload' = dari file, 'manual' = ditetapkan user. */
  sumberHarga: string;
  /** Target margin khusus SKU ini (null = ikut setelan toko). */
  targetMarginOverride: number | null;
  /** Target margin efektif yang dipakai (override ?? setelan toko). */
  targetMarginEfektif: number;
  /** Harga rekomendasi sistem (tolak ukur sinkron). */
  hargaSistem: number | null;
  /** TRUE bila harga MP sudah sama dengan harga sistem. */
  sinkron: boolean;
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
    hargaManual: row.harga_manual === null || row.harga_manual === undefined ? null : Number(row.harga_manual),
    diskonPersen: Number(row.diskon_persen || 0),
    diskonNominal: Number(row.diskon_nominal || 0),
    sumberHarga: row.sumber_harga || 'upload',
    targetMarginOverride: row.target_margin_override === null || row.target_margin_override === undefined
      ? null
      : Number(row.target_margin_override),
    targetMarginEfektif: row.target_margin_override !== null && row.target_margin_override !== undefined
      ? Number(row.target_margin_override)
      : Number(row.setelan_target_margin || 0),
    hargaSistem: num(row.harga_sistem),
    sinkron: !!row.sinkron,
  };
}

const SELECT_SQL = `SELECT l.*, t.nama AS toko_nama, t.marketplace,
       t.target_margin_persen AS setelan_target_margin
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
  /** Harga rekomendasi sistem (untuk tolak ukur sinkron). Bila kosong = hargaReal. */
  hargaSistem?: number;
  /** Paksa status sinkron (default: true bila sumber 'manual' = harga sistem). */
  sinkron?: boolean;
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
        hpp_snapshot, laba, margin_persen, tayang, sumber, harga_sistem, sinkron, terakhir_sync)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,NOW())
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
       harga_sistem = COALESCE(EXCLUDED.harga_sistem, sku_toko_listing.harga_sistem),
       sinkron = EXCLUDED.sinkron,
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
      // harga_sistem: bila manual (rekomendasi) = hargaReal; sinkron default true.
      data.hargaSistem !== undefined ? data.hargaSistem : (data.sumber === 'manual' ? data.hargaReal : null),
      data.sinkron !== undefined ? data.sinkron : (data.sumber === 'manual'),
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

/**
 * Hitung ulang fee, laba, margin, dan harga pada listing yang SUDAH tersimpan
 * memakai setelan toko terkini. Dipakai saat setelan toko diubah, atau lewat
 * tombol manual di UI.
 *
 * Snapshot harga_real & stok tidak diubah; hanya turunan biaya yang diperbarui.
 *
 * @param tokoMpId  batasi ke satu toko marketplace (opsional — kosong = semua toko)
 * @returns jumlah listing yang diperbarui
 */
export async function hitungUlangListing(tokoMpId?: string, tokoOwnerId?: string): Promise<number> {
  const owner = tokoOwnerId || DEFAULT_TOKO;

  const params: any[] = [owner];
  let filterToko = '';
  if (tokoMpId) { params.push(tokoMpId); filterToko = ' AND l.toko_mp_id = $2'; }

  const { rows } = await query(
    `SELECT l.id, l.sku_id, l.harga_real, l.hpp_snapshot AS hpp_lama,
            sm.harga_beli_baru,
            k.persen_fee, k.fee_lain, k.fee_nominal, k.pajak_persen,
            k.operasional_persen, k.target_margin_persen
       FROM sku_toko_listing l
       JOIN marketplace_toko k ON k.id = l.toko_mp_id
       LEFT JOIN sku_master sm ON sm.id = l.sku_id
      WHERE l.toko_id = $1${filterToko}`,
    params
  );

  let diperbarui = 0;
  for (const r of rows) {
    // HPP: pakai HPP master terkini bila ada, selain itu pakai snapshot lama.
    const hpp = Number(r.harga_beli_baru) > 0 ? Number(r.harga_beli_baru) : Number(r.hpp_lama) || 0;
    const hit = hitungListing({
      hargaReal: Number(r.harga_real) || 0,
      feePersen: (Number(r.persen_fee) || 0) + (Number(r.fee_lain) || 0),
      feeNominal: Number(r.fee_nominal) || 0,
      hpp,
      targetMargin: Number(r.target_margin_persen) || 0,
      pajakPersen: Number(r.pajak_persen) || 0,
      operasionalPersen: Number(r.operasional_persen) || 0,
    });

    await query(
      `UPDATE sku_toko_listing
          SET fee_persen = $1, fee_nominal = $2, hpp_snapshot = $3,
              laba = $4, margin_persen = $5, updated_at = NOW()
        WHERE id = $6 AND toko_id = $7`,
      [hit.feePersen, hit.feeTotal, hit.hppEfektif, hit.laba, hit.marginPersen, r.id, owner]
    );
    diperbarui++;
  }

  return diperbarui;
}

/**
 * Tandai listing lama yang TIDAK muncul di file upload terbaru sebagai tidak tayang.
 *
 * Kasus nyata: file export TikTok "non aktif" kosong (tidak memuat produk),
 * dan file "aktif" hanya memuat produk yang aktif. Tanpa langkah ini, produk
 * nonaktif akan tetap tercatat "tayang" selamanya karena tidak pernah disebut
 * di file mana pun.
 *
 * PENGAMAN (penting):
 *  - File kosong -> tidak menandai apa pun.
 *  - Bila file hanya memuat SEBAGIAN kecil produk (mis. upload 10 dari 2000),
 *    penandaan dibatalkan karena hampir pasti file-nya tidak lengkap.
 *    Batas: maksimum 60% listing boleh ditandai dalam satu upload.
 *
 * @param skuMpYangAda  daftar SKU marketplace yang muncul di file
 * @returns {{ ditandai: number, dibatalkan: boolean, alasan: string }}
 */
export async function tandaiHilang(
  skuMpYangAda: string[],
  tokoMpId: string,
  tokoOwnerId?: string
): Promise<{ ditandai: number; dibatalkan: boolean; alasan: string }> {
  const owner = tokoOwnerId || DEFAULT_TOKO;
  const ada = (Array.isArray(skuMpYangAda) ? skuMpYangAda : [])
    .map(s => String(s || '').trim().toUpperCase())
    .filter(Boolean);

  // File kosong: jangan tandai apa pun.
  if (ada.length === 0) {
    return { ditandai: 0, dibatalkan: true, alasan: 'File tidak memuat SKU.' };
  }

  // Hitung listing tayang yang akan terdampak sebelum mengubah apa pun.
  const { rows } = await query(
    `SELECT
        COUNT(*)::int AS total_tayang,
        COUNT(*) FILTER (WHERE UPPER(COALESCE(sku_mp,'')) <> ALL($3::text[]))::int AS akan_hilang
       FROM sku_toko_listing
      WHERE toko_id = $1 AND toko_mp_id = $2 AND tayang = TRUE`,
    [owner, tokoMpId, ada]
  );
  const totalTayang = Number(rows[0]?.total_tayang || 0);
  const akanHilang = Number(rows[0]?.akan_hilang || 0);

  // Pengaman: file kemungkinan tidak lengkap. Upload parsial tidak boleh
  // mematikan sebagian besar listing.
  const BATAS = 0.6; // maksimum 60%
  if (totalTayang > 0 && akanHilang / totalTayang > BATAS) {
    return {
      ditandai: 0,
      dibatalkan: true,
      alasan:
        `Dibatalkan: ${akanHilang} dari ${totalTayang} listing (${Math.round((akanHilang / totalTayang) * 100)}%) ` +
        `akan jadi tidak tayang. Kemungkinan file hanya memuat sebagian produk. ` +
        `Upload semua file batch sekaligus, atau periksa kelengkapan export.`,
    };
  }

  const { rowCount } = await query(
    `UPDATE sku_toko_listing
        SET tayang = FALSE, updated_at = NOW()
      WHERE toko_id = $1
        AND toko_mp_id = $2
        AND tayang = TRUE
        AND array_length($3::text[], 1) > 0
        AND UPPER(COALESCE(sku_mp, '')) <> ALL($3::text[])`,
    [owner, tokoMpId, ada]
  );

  return { ditandai: rowCount || 0, dibatalkan: false, alasan: '' };
}

/** Daftar listing yang ditandai tidak tayang karena tidak ada di file terakhir (maks 100). */
export async function getHilang(tokoMpId: string, tokoOwnerId?: string): Promise<Array<{
  id: string; skuMp: string; namaMp: string; hargaReal: number | null; laba: number | null;
}>> {
  const { rows } = await query(
    `SELECT id, sku_mp, nama_mp, harga_real, laba
       FROM sku_toko_listing
      WHERE toko_id = $1 AND toko_mp_id = $2 AND tayang = FALSE
      ORDER BY updated_at DESC
      LIMIT 100`,
    [tokoOwnerId || DEFAULT_TOKO, tokoMpId]
  );
  return rows.map(r => ({
    id: r.id,
    skuMp: r.sku_mp || '',
    namaMp: r.nama_mp || '',
    hargaReal: r.harga_real === null ? null : Number(r.harga_real),
    laba: r.laba === null ? null : Number(r.laba),
  }));
}

export interface EditHargaInput {
  /** Harga tayang manual. null/undefined = kembali ke harga upload. */
  hargaManual?: number | null;
  diskonPersen?: number;
  diskonNominal?: number;
  /** Target margin khusus SKU ini. null = ikut setelan toko. */
  targetMarginOverride?: number | null;
}

/**
 * Ubah harga tayang & diskon untuk SATU listing (satu SKU di satu toko).
 *
 * Harga efektif = (hargaManual ?? hargaReal) − (persen × harga) − nominal
 * Laba & margin dihitung ulang dari harga efektif tersebut, memakai setelan
 * toko terkini (fee, pajak, operasional).
 *
 * Aman: hanya menyentuh baris yang diberikan; status tayang & harga upload tetap.
 */
export async function editHargaListing(
  listingId: string,
  data: EditHargaInput,
  tokoOwnerId?: string
): Promise<SkuTokoListing | null> {
  const owner = tokoOwnerId || DEFAULT_TOKO;

  const existing = await queryRow(
    `SELECT l.*, k.persen_fee, k.fee_lain, k.fee_nominal, k.pajak_persen,
            k.operasional_persen, k.target_margin_persen
       FROM sku_toko_listing l
       JOIN marketplace_toko k ON k.id = l.toko_mp_id
      WHERE l.id = $1 AND l.toko_id = $2`,
    [listingId, owner]
  );
  if (!existing) return null;

  // Harga dasar: manual bila ada, selain itu harga dari upload.
  const hargaDasar = data.hargaManual !== undefined && data.hargaManual !== null
    ? Number(data.hargaManual)
    : Number(existing.harga_real || 0);
  if (!Number.isFinite(hargaDasar) || hargaDasar < 0) return null;

  const persen = data.diskonPersen !== undefined ? Number(data.diskonPersen) : Number(existing.diskon_persen || 0);
  const nominal = data.diskonNominal !== undefined ? Number(data.diskonNominal) : Number(existing.diskon_nominal || 0);
  if (!Number.isFinite(persen) || persen < 0 || persen > 100) return null;
  if (!Number.isFinite(nominal) || nominal < 0) return null;

  // Diskon efektif = persen × harga dasar + nominal, tidak boleh melebihi harga.
  const potonganPersen = Math.round(hargaDasar * persen / 100);
  const totalDiskon = Math.min(hargaDasar, potonganPersen + nominal);
  const hargaEfektif = Math.max(0, hargaDasar - totalDiskon);

  // HPP dari master (fallback ke snapshot).
  const { rows: hppRows } = await query(
    'SELECT harga_beli_baru FROM sku_master WHERE id = $1',
    [existing.sku_id]
  );
  const hpp = Number(hppRows[0]?.harga_beli_baru) > 0
    ? Number(hppRows[0].harga_beli_baru)
    : Number(existing.hpp_snapshot || 0);

  const hit = hitungListing({
    hargaReal: hargaEfektif,
    feePersen: (Number(existing.persen_fee) || 0) + (Number(existing.fee_lain) || 0),
    feeNominal: Number(existing.fee_nominal) || 0,
    hpp,
    // Target margin: override per SKU bila diisi, selain itu setelan toko.
    targetMargin: data.targetMarginOverride !== undefined && data.targetMarginOverride !== null
      ? Number(data.targetMarginOverride)
      : (Number(existing.target_margin_persen) || 0),
    pajakPersen: Number(existing.pajak_persen) || 0,
    operasionalPersen: Number(existing.operasional_persen) || 0,
  });

  // Kolom target_margin_override: null berarti kembali ke setelan toko.
  const override = data.targetMarginOverride === undefined
    ? (existing.target_margin_override === null ? null : Number(existing.target_margin_override))
    : (data.targetMarginOverride === null ? null : Number(data.targetMarginOverride));

  await query(
    `UPDATE sku_toko_listing
        SET harga_manual = $1, diskon_persen = $2, diskon_nominal = $3,
            sumber_harga = $4, harga_setelah_diskon = $5,
            fee_persen = $6, fee_nominal = $7, hpp_snapshot = $8,
            laba = $9, margin_persen = $10,
            target_margin_override = $11, updated_at = NOW()
      WHERE id = $12 AND toko_id = $13`,
    [
      data.hargaManual === undefined || data.hargaManual === null ? null : hargaDasar,
      persen, nominal,
      data.hargaManual === undefined || data.hargaManual === null ? 'upload' : 'manual',
      hargaEfektif,
      hit.feePersen, hit.feeTotal, hit.hppEfektif,
      hit.laba, hit.marginPersen,
      override,
      listingId, owner,
    ]
  );

  const saved = await getListingBySku(existing.sku_id, owner);
  return saved.find(l => l.id === listingId) || null;
}

/** Hapus satu listing (mis. SKU tidak lagi tayang di toko itu). */
export async function deleteListing(id: string, tokoId?: string): Promise<boolean> {
  const { rowCount } = await query(
    'DELETE FROM sku_toko_listing WHERE id = $1 AND toko_id = $2',
    [id, tokoId || DEFAULT_TOKO]
  );
  return (rowCount || 0) > 0;
}

/* ── Rekomendasi harga & diskon per listing ─────────────────────────────── */

/**
 * Hitung harga rekomendasi (harga usulan) untuk SATU listing berdasarkan HPP +
 * setelan toko (+ override target margin per SKU). Mengembalikan harga usulan dan
 * angka laba/margin saat ini & saat rekomendasi.
 */
export async function hitungRekomendasiListing(
  listingId: string,
  tokoOwnerId?: string
): Promise<{ hargaUsulan: number | null; hargaSekarang: number; targetMargin: number; labaSekarang: number | null; labaSaatRekomendasi: number | null } | null> {
  const owner = tokoOwnerId || DEFAULT_TOKO;
  const r = await queryRow(
    `SELECT l.*, sm.harga_beli_baru,
            k.persen_fee, k.fee_lain, k.fee_nominal, k.pajak_persen,
            k.operasional_persen, k.target_margin_persen
       FROM sku_toko_listing l
       JOIN sku_master sm ON sm.id = l.sku_id
       JOIN marketplace_toko k ON k.id = l.toko_mp_id
      WHERE l.id = $1 AND l.toko_id = $2`,
    [listingId, owner]
  );
  if (!r) return null;

  const hpp = Number(r.harga_beli_baru) > 0 ? Number(r.harga_beli_baru) : Number(r.hpp_snapshot || 0);
  const targetMargin = r.target_margin_override !== null && r.target_margin_override !== undefined
    ? Number(r.target_margin_override)
    : Number(r.target_margin_persen || 0);
  const hargaSekarang = Number(r.harga_manual ?? r.harga_real ?? 0);
  const diskon = Math.min(hargaSekarang, Math.round(hargaSekarang * (Number(r.diskon_persen) || 0) / 100) + (Number(r.diskon_nominal) || 0));

  const dasar = {
    feePersen: (Number(r.persen_fee) || 0) + (Number(r.fee_lain) || 0),
    feeNominal: Number(r.fee_nominal) || 0,
    hpp,
    targetMargin,
    pajakPersen: Number(r.pajak_persen) || 0,
    operasionalPersen: Number(r.operasional_persen) || 0,
  };

  const sekarang = hitungListing({ ...dasar, hargaReal: hargaSekarang, diskon });
  const hargaUsulan = sekarang.hargaUsulan;
  const saatRek = hargaUsulan !== null ? hitungListing({ ...dasar, hargaReal: hargaUsulan }) : null;

  return {
    hargaUsulan,
    hargaSekarang,
    targetMargin,
    labaSekarang: sekarang.laba,
    labaSaatRekomendasi: saatRek ? saatRek.laba : null,
  };
}

/**
 * Tetapkan harga sistem sebuah listing = harga rekomendasi (dari HPP + setelan toko).
 * Setelah ini, listing jadi "belum sinkron" → muncul di Perlu Update untuk dikonfirmasi
 * menjadi Task Harga. Mengembalikan harga rekomendasi yang dipakai.
 */
export async function jadikanHargaSistemRekomendasi(
  listingId: string,
  hargaRekomendasi: number | null,
  tokoOwnerId?: string
): Promise<number | null> {
  const owner = tokoOwnerId || DEFAULT_TOKO;
  // Bila hargaRekomendasi tidak diberikan → hitung otomatis dari setelan.
  let harga = Number(hargaRekomendasi) || 0;
  if (harga <= 0) {
    const rek = await hitungRekomendasiListing(listingId, owner);
    harga = Number(rek?.hargaUsulan) || 0;
  }
  if (harga <= 0) return null;

  await query(
    `UPDATE sku_toko_listing SET harga_sistem = $1, sinkron = FALSE, updated_at = NOW()
      WHERE id = $2 AND toko_id = $3`,
    [harga, listingId, owner]
  );
  return harga;
}

/** Tetapkan diskon target (diskon_sistem) sebuah listing untuk dipasang di MP. */
export async function setDiskonSistem(
  listingId: string,
  diskonPersen: number,
  tokoOwnerId?: string
): Promise<{ ok: boolean; diskonPersen: number; diskonTerpasang: number } | null> {
  const owner = tokoOwnerId || DEFAULT_TOKO;
  const p = Math.max(0, Math.min(100, Number(diskonPersen) || 0));
  const r = await queryRow('SELECT diskon_persen FROM sku_toko_listing WHERE id = $1 AND toko_id = $2', [listingId, owner]);
  if (!r) return null;
  await query(
    'UPDATE sku_toko_listing SET diskon_sistem = $1, updated_at = NOW() WHERE id = $2 AND toko_id = $3',
    [p, listingId, owner]
  );
  return { ok: true, diskonPersen: p, diskonTerpasang: Number(r.diskon_persen || 0) };
}

