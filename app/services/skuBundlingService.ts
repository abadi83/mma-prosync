import { query, queryRow } from '@/lib/db';
import { susunSkuBundling, hitungHppBundling, hashBundling } from '@/app/lib/skuBundling';
import { rekomendasiSemuaTokoVarian } from '@/app/lib/skuVarian';
import { getMarketplaceToko } from './marketplaceTokoService';

const DEFAULT_TOKO = process.env.DEFAULT_TOKO_ID || 'a0a0a0a0-0000-0000-0000-000000000001';

export interface InputBundlingKomponen {
  /** id SKU komponen di sku_master. */
  komponenSkuId: string;
  qty?: number;
}

export interface HasilBundling {
  id: string;
  sku: string;
  nama: string;
  totalHpp: number;
  hash: string;
  komponen: Array<{ komponenSkuId: string; sku: string; nama: string; qty: number; hargaSatuan: number; subtotal: number }>;
  valid: boolean;
  alasan: string[];
}

/**
 * Buat SKU Bundling BARU dari beberapa SKU komponen existing.
 *
 * Langkah:
 *   1. Validasi: minimal 2 komponen, tiap komponen ada di master.
 *   2. Susun kode otomatis 'BNDL-<k1>+<k2>+...' dan pastikan belum dipakai.
 *   3. Insert SKU baru ke sku_master (sku_bundling=TRUE, sku_varian=TRUE,
 *      tipe_stok='share', parent_sku = kode komponen pertama agar stok ikut induk).
 *   4. HPP = Σ HPP komponen → simpan ke hpp_varian + harga_beli_baru (Harga Modal) + harga_jual_baru.
 *   5. Simpan komponen ke sku_komponen (tipe 'sku').
 *
 * @returns hasil bundling (dengan id SKU baru) atau error.
 */
export async function createBundling(
  input: { nama: string; komponen: InputBundlingKomponen[]; kategori?: string; satuan?: string; hargaJualBaru?: number },
  tokoId?: string
): Promise<HasilBundling> {
  const owner = tokoId || DEFAULT_TOKO;
  const nama = String(input.nama || '').trim();
  const komponen = Array.isArray(input.komponen) ? input.komponen.filter(k => k?.komponenSkuId) : [];

  if (!nama) {
    const err: any = new Error('Nama produk bundling wajib diisi.');
    err.code = 'BUNDLING_NAMA_KOSONG';
    throw err;
  }
  if (komponen.length < 2) {
    const err: any = new Error('Bundling butuh minimal 2 SKU komponen.');
    err.code = 'BUNDLING_KOMPONEN_KURANG';
    throw err;
  }

  // 1. Ambil data tiap komponen (kode, nama, harga beli) dari master.
  const ids = komponen.map(k => k.komponenSkuId);
  const { rows: masterRows } = await query(
    `SELECT id, sku, nama, COALESCE(harga_beli_baru, 0) AS harga_beli_baru
       FROM sku_master WHERE toko_id = $1 AND id = ANY($2::uuid[])`,
    [owner, ids]
  );
  const petaMaster = new Map(masterRows.map(r => [r.id, r]));

  const barisKomponen: HasilBundling['komponen'] = [];
  const kodeKomponen: string[] = [];
  for (const k of komponen) {
    const m: any = petaMaster.get(k.komponenSkuId);
    if (!m) continue;
    const qty = Math.max(1, Math.trunc(Number(k.qty) || 1));
    const harga = Number(m.harga_beli_baru) || 0;
    kodeKomponen.push(String(m.sku));
    barisKomponen.push({
      komponenSkuId: m.id,
      sku: String(m.sku),
      nama: String(m.nama || ''),
      qty,
      hargaSatuan: harga,
      subtotal: Math.round(qty * harga),
    });
  }
  if (barisKomponen.length < 2) {
    const err: any = new Error('SKU komponen tidak ditemukan (minimal 2 yang valid).');
    err.code = 'BUNDLING_KOMPONEN_TIDAK_ADA';
    throw err;
  }

  // 2. Susun kode & cek unik.
  const skuBaru = susunSkuBundling(kodeKomponen);
  const bentrok = await queryRow(
    'SELECT id FROM sku_master WHERE toko_id = $1 AND UPPER(sku) = UPPER($2) LIMIT 1',
    [owner, skuBaru]
  );
  if (bentrok) {
    const err: any = new Error(`Kode bundling "${skuBaru}" sudah ada. Ubah kombinasi komponen.`);
    err.code = 'SKU_DUPLIKAT';
    throw err;
  }

  // 3. Hitung HPP dari komponen.
  const hit: any = hitungHppBundling(barisKomponen.map(k => ({ tipe: 'sku', ...k })));
  const hash = hashBundling(barisKomponen.map(k => ({ tipe: 'sku', ...k })));
  const totalHpp = hit.totalHpp;
  const hargaJualBaru = Math.max(0, Number(input.hargaJualBaru) || 0);

  // 4. Insert SKU baru (stok ikut induk = komponen pertama).
  const { rows: ins } = await query(
    `INSERT INTO sku_master
       (toko_id, sku, nama, kategori, satuan, harga_beli_baru, harga_jual,
        stok, min_stok, aktif, parent_sku, tipe_stok,
        sku_varian, sku_bundling, hpp_varian, varian_hash, bundling_hash, harga_jual_baru)
     VALUES ($1,$2,$3,$4,$5,$6,0, 0,0,1, $7,'share', TRUE,TRUE,$8,$9,$9,$10)
     RETURNING id, sku`,
    [
      owner, skuBaru, nama, input.kategori || '', input.satuan || 'pcs',
      totalHpp, kodeKomponen[0], totalHpp, hash, hargaJualBaru,
    ]
  );
  const id = ins[0].id;

  // 5. Simpan komponen ke sku_komponen (tipe 'sku').
  let urutan = 0;
  for (const k of barisKomponen) {
    await query(
      `INSERT INTO sku_komponen
         (toko_id, sku_olahan_id, tipe, komponen_sku_id, nama_bebas, qty, harga_satuan, satuan, urutan)
       VALUES ($1::uuid,$2::uuid,'sku',$3::uuid,NULL,$4::numeric,$5::numeric,$6,$7::int)`,
      [owner, id, k.komponenSkuId, k.qty, k.hargaSatuan, 'pcs', urutan++]
    );
  }

  return {
    id,
    sku: skuBaru,
    nama,
    totalHpp,
    hash,
    komponen: barisKomponen,
    valid: hit.valid,
    alasan: hit.alasan,
  };
}

/* ── Auto-tayang: isi harga rekomendasi ke semua toko MP ─────────────────── */

/**
 * Otomatis tayangkan SKU (bundling) ke SEMUA toko marketplace dengan harga
 * rekomendasi sesuai setelan tiap toko. Meng-upsert listing (tayang=true)
 * dengan harga = harga usulan. Bila `hargaJualBaru` diisi, harga tersebut dipakai
 * seragam (override); selain itu pakai rekomendasi per toko.
 *
 * @returns jumlah toko yang ditayangkan
 */
export async function autoTayangBundling(
  skuId: string,
  data: { totalHpp: number; hargaJualBaru?: number },
  tokoId?: string
): Promise<number> {
  const owner = tokoId || DEFAULT_TOKO;
  const totalHpp = Number(data.totalHpp) || 0;
  const override = Number(data.hargaJualBaru) || 0;

  const sm = await queryRow('SELECT COALESCE(harga_beli_baru,0) AS hpp FROM sku_master WHERE id = $1 AND toko_id = $2', [skuId, owner]);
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

export interface RingkasBundling {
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
  tipeStok: string;
}

/** Daftar semua SKU Bundling (sku_bundling = TRUE) + ringkasan HPP & harga. */
export async function getDaftarBundling(tokoId?: string): Promise<RingkasBundling[]> {
  const owner = tokoId || DEFAULT_TOKO;

  // Segarkan harga komponen 'sku' agar hash bisa dibandingkan.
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
            sm.bundling_hash, COALESCE(sm.parent_sku,'') AS parent_sku, sm.tipe_stok,
            (SELECT COUNT(*)::int FROM sku_komponen k WHERE k.sku_olahan_id = sm.id) AS jumlah_komponen
       FROM sku_master sm
      WHERE sm.toko_id = $1 AND sm.sku_bundling = TRUE
      ORDER BY sm.nama`,
    [owner]
  );

  const hashTerkini = new Map<string, string>();
  if (rows.length > 0) {
    const { rows: komp } = await query(
      `SELECT k.sku_olahan_id, k.komponen_sku_id, a.nama AS komponen_nama, k.qty, k.harga_satuan
         FROM sku_komponen k
         LEFT JOIN sku_master a ON a.id = k.komponen_sku_id
        WHERE k.toko_id = $1 AND k.sku_olahan_id = ANY($2::uuid[])`,
      [owner, rows.map(r => r.id)]
    );
    const perSku = new Map<string, any[]>();
    for (const k of komp) {
      const list = perSku.get(k.sku_olahan_id) || [];
      list.push({ tipe: 'sku', komponenSkuId: k.komponen_sku_id, nama: k.komponen_nama || '', qty: Number(k.qty || 0), hargaSatuan: Number(k.harga_satuan || 0) });
      perSku.set(k.sku_olahan_id, list);
    }
    for (const [id, list] of perSku) hashTerkini.set(id, hashBundling(list));
  }

  return rows.map(r => {
    const hpp = Number(r.hpp_varian || 0);
    const hashLama = String(r.bundling_hash || '');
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
      tipeStok: r.tipe_stok || 'mandiri',
    };
  });
}

/** Rekomendasi harga bundling per toko marketplace (reuse rumus SKU Varian). */
export async function rekomendasiBundling(
  totalHpp: number,
  hargaJualLama: number,
  tokoId?: string
): Promise<Array<Record<string, any>>> {
  const owner = tokoId || DEFAULT_TOKO;
  const daftarToko = await getMarketplaceToko(owner);
  return rekomendasiSemuaTokoVarian(totalHpp, daftarToko, hargaJualLama) as Array<Record<string, any>>;
}

/**
 * Tandai bundling sebagai tayang di toko marketplace (upsert listing manual),
 * lalu set harga_jual master = harga tayang. Dipakai saat user mencentang
 * "sudah tayang" setelah upload ke MP.
 */
export async function tandaiTayangBundling(
  skuId: string,
  data: { tokoMpId: string; harga: number; diskonPersen?: number; diskonNominal?: number },
  tokoId?: string
): Promise<{ ok: boolean }> {
  const owner = tokoId || DEFAULT_TOKO;
  const harga = Math.max(0, Number(data.harga) || 0);
  if (!data.tokoMpId || harga <= 0) return { ok: false };

  const { upsertListing } = await import('./skuTokoListingService');
  const t = await queryRow('SELECT * FROM marketplace_toko WHERE id = $1 AND toko_id = $2', [data.tokoMpId, owner]);
  if (!t) return { ok: false };

  const sm = await queryRow('SELECT COALESCE(harga_beli_baru,0) AS hpp FROM sku_master WHERE id = $1 AND toko_id = $2', [skuId, owner]);
  await upsertListing({
    skuId,
    tokoMpId: data.tokoMpId,
    hargaReal: harga,
    diskon: Number(data.diskonNominal) || 0,
    feePersen: (Number(t.persen_fee) || 0) + (Number(t.fee_lain) || 0),
    feeNominal: Number(t.fee_nominal) || 0,
    hpp: Number(sm?.hpp) || 0,
    targetMargin: Number(t.target_margin_persen) || 0,
    pajakPersen: Number(t.pajak_persen) || 0,
    operasionalPersen: Number(t.operasional_persen) || 0,
    tayang: true,
    sumber: 'manual',
  }, owner);

  // Harga jual master juga mengikuti harga tayang pertama (opsional).
  return { ok: true };
}

