import { query, queryRow } from '@/lib/db';

export interface SkuItem {
  createdAt?: string;
  id: string; sku: string; nama: string; grade: string; kodeSupplierVarian: string;
  statusEditGambar: string; statusUploadToko: string; supplier: string; kategori: string;
  /** Sub kategori (nama) — dipilih dari master kategori & sub kategori. */
  subKategori?: string;
  satuan: string; hargaModalLama: number; hargaBaru: number; hargaJual: number;
  diskonPersen: number; hargaDiskon: number;
  stok: number; minStok: number; aktif: number; perubahanHargaBeli: string;
  videoKonten: boolean; gambarToko: string;
  paketBesar: boolean;
  parentSku: string; tipeStok: 'share' | 'mandiri';
  /** TRUE bila SKU ini hasil produksi/rakitan (badge 🔧). */
  skuProduksi?: boolean;
  /** HPP hasil hitung komponen + jasa (khusus SKU produksi). */
  hppProduksi?: number;
  /** TRUE bila SKU ini SKU Varian (gabungan beberapa SKU komponen — badge 🔗). */
  skuVarian?: boolean;
  /** HPP presisi hasil rekalkulasi SKU Varian. */
  hppVarian?: number;
  /** Harga jual SEBELUM rekalkulasi SKU Varian (acuan perbandingan). */
  hargaJualLama?: number;
  /** Harga jual rekomendasi SKU Varian (belum tentu diterapkan ke hargaJual). */
  hargaJualBaru?: number;
  /** TRUE bila SKU ini SKU Bundling (gabungan SKU komponen menjadi SKU baru — badge 🎁). */
  skuBundling?: boolean;
}

const DEFAULT_TOKO = process.env.DEFAULT_TOKO_ID || 'a0a0a0a0-0000-0000-0000-000000000001';

const SELECT_SQL = `SELECT id, created_at, sku, nama, grade, kode_supplier_varian, status_edit_gambar, status_upload_toko,
  supplier, kategori, sub_kategori, satuan, harga_modal_lama, harga_beli_baru, harga_jual, diskon_persen, harga_diskon, stok, min_stok, aktif, perubahan_harga_beli,
  video_konten, gambar_toko, paket_besar, COALESCE(parent_sku,'') AS parent_sku, tipe_stok,
  COALESCE(sku_produksi, FALSE) AS sku_produksi, COALESCE(hpp_produksi, 0) AS hpp_produksi,
  COALESCE(sku_varian, FALSE) AS sku_varian, COALESCE(hpp_varian, 0) AS hpp_varian,
  COALESCE(harga_jual_lama, 0) AS harga_jual_lama, COALESCE(harga_jual_baru, 0) AS harga_jual_baru,
  COALESCE(sku_bundling, FALSE) AS sku_bundling
  FROM sku_master`;

function mapRow(row: any): SkuItem {
  return {
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : undefined,
    id: row.id, sku: row.sku, nama: row.nama, grade: row.grade || '', kodeSupplierVarian: row.kode_supplier_varian || '',
    statusEditGambar: row.status_edit_gambar || '', statusUploadToko: row.status_upload_toko || '', supplier: row.supplier || '',
    kategori: row.kategori || '', subKategori: row.sub_kategori || '', satuan: row.satuan || 'pcs', hargaModalLama: row.harga_modal_lama || 0,
    hargaBaru: row.harga_beli_baru || 0, hargaJual: row.harga_jual || 0,
    diskonPersen: row.diskon_persen || 0, hargaDiskon: row.harga_diskon || 0,
    stok: row.stok || 0, minStok: row.min_stok || 0,
    aktif: row.aktif ?? 1, perubahanHargaBeli: row.perubahan_harga_beli || '',
    videoKonten: !!row.video_konten, gambarToko: row.gambar_toko || '',
    paketBesar: !!row.paket_besar,
    parentSku: row.parent_sku || '',
    tipeStok: row.tipe_stok === 'share' ? 'share' : 'mandiri',
    skuProduksi: !!row.sku_produksi,
    hppProduksi: Number(row.hpp_produksi || 0),
    skuVarian: !!row.sku_varian,
    hppVarian: Number(row.hpp_varian || 0),
    hargaJualLama: Number(row.harga_jual_lama || 0),
    hargaJualBaru: Number(row.harga_jual_baru || 0),
    skuBundling: !!row.sku_bundling,
  };
}

export async function getAllSku(tokoId?: string): Promise<SkuItem[]> {
  const { rows } = await query(`${SELECT_SQL} WHERE toko_id = $1 ORDER BY nama`, [tokoId || DEFAULT_TOKO]);
  return rows.map(mapRow);
}

export async function getSkuByCode(sku: string, tokoId?: string): Promise<SkuItem | null> {
  const row = await queryRow(`${SELECT_SQL} WHERE toko_id = $1 AND sku = $2`, [tokoId || DEFAULT_TOKO, sku]);
  return row ? mapRow(row) : null;
}

/** Ambil satu SKU berdasarkan id (dipakai form SKU Produksi saat mode ubah). */
export async function getSkuById(id: string, tokoId?: string): Promise<SkuItem | null> {
  const row = await queryRow(`${SELECT_SQL} WHERE toko_id = $1 AND id = $2`, [tokoId || DEFAULT_TOKO, id]);
  return row ? mapRow(row) : null;
}

/** Ambil gambar SKU per kode (terpisah dari getAllSku supaya localStorage tidak membengkak) */
export async function getSkuGambarMap(skus: string[], tokoId?: string): Promise<Record<string, string | null>> {
  if (!skus || skus.length === 0) return {};
  const { rows } = await query(
    `SELECT sku, gambar FROM sku_master WHERE toko_id = $1 AND sku = ANY($2::text[])`,
    [tokoId || DEFAULT_TOKO, skus]
  );
  const map: Record<string, string | null> = {};
  for (const s of skus) map[s] = null;
  for (const r of rows) map[r.sku] = r.gambar || null;
  return map;
}

export async function setSkuGambar(sku: string, gambar: string, tokoId?: string): Promise<boolean> {
  const { rowCount } = await query(
    `UPDATE sku_master SET gambar = $3, updated_at = NOW() WHERE toko_id = $1 AND sku = $2`,
    [tokoId || DEFAULT_TOKO, sku, gambar || null]
  );
  return (rowCount || 0) > 0;
}

export async function createSku(
  data: Omit<SkuItem, 'id'>,
  tokoId?: string,
  buatBaru = false
): Promise<SkuItem> {
  const owner = tokoId || DEFAULT_TOKO;

  // buatBaru: pembuatan SKU BARU (mis. dari form SKU Produksi) tidak boleh menimpa
  // SKU yang sudah ada — upsert akan mengosongkan harga jual/stok yang sudah diisi.
  if (buatBaru) {
    const ada = await queryRow(
      'SELECT id FROM sku_master WHERE toko_id = $1 AND UPPER(sku) = UPPER($2) LIMIT 1',
      [owner, data.sku]
    );
    if (ada) {
      const err: any = new Error(`SKU "${data.sku}" sudah dipakai. Gunakan kode lain.`);
      err.code = 'SKU_DUPLIKAT';
      throw err;
    }
  }

  const { rows } = await query(
    `INSERT INTO sku_master (toko_id, sku, nama, grade, kode_supplier_varian, status_edit_gambar, status_upload_toko,
      supplier, kategori, sub_kategori, satuan, harga_modal_lama, harga_beli_baru, harga_jual, diskon_persen, harga_diskon, stok, min_stok, aktif, perubahan_harga_beli,
      video_konten, gambar_toko, paket_besar, parent_sku, tipe_stok)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25)
     ON CONFLICT (toko_id, sku) DO UPDATE SET
       nama=EXCLUDED.nama, grade=EXCLUDED.grade, kode_supplier_varian=EXCLUDED.kode_supplier_varian,
       status_edit_gambar=EXCLUDED.status_edit_gambar, status_upload_toko=EXCLUDED.status_upload_toko,
       supplier=EXCLUDED.supplier, kategori=EXCLUDED.kategori,
       -- Sub kategori hanya ditimpa bila dikirim (impor lama tanpa kolom ini tidak menghapus isian lama).
       sub_kategori=CASE WHEN EXCLUDED.sub_kategori = '' AND sku_master.sub_kategori IS NOT NULL
                         THEN sku_master.sub_kategori ELSE EXCLUDED.sub_kategori END,
       satuan=EXCLUDED.satuan,
       harga_modal_lama=EXCLUDED.harga_modal_lama, harga_beli_baru=EXCLUDED.harga_beli_baru,
       harga_jual=EXCLUDED.harga_jual, diskon_persen=EXCLUDED.diskon_persen, harga_diskon=EXCLUDED.harga_diskon,
       stok=EXCLUDED.stok, min_stok=EXCLUDED.min_stok,
       aktif=EXCLUDED.aktif, perubahan_harga_beli=EXCLUDED.perubahan_harga_beli,
       video_konten=EXCLUDED.video_konten, gambar_toko=EXCLUDED.gambar_toko, paket_besar=EXCLUDED.paket_besar,
       parent_sku=EXCLUDED.parent_sku, tipe_stok=EXCLUDED.tipe_stok, updated_at=NOW()
     RETURNING *`,
    [tokoId || DEFAULT_TOKO, data.sku, data.nama, data.grade, data.kodeSupplierVarian, data.statusEditGambar,
     data.statusUploadToko, data.supplier, data.kategori, data.subKategori || '', data.satuan || 'pcs', data.hargaModalLama || 0,
     data.hargaBaru || 0, data.hargaJual || 0, data.diskonPersen || 0, data.hargaDiskon || 0,
     data.stok || 0, data.minStok || 0, data.aktif ?? 1, data.perubahanHargaBeli || '',
     data.videoKonten ? true : false, data.gambarToko || '', data.paketBesar ? true : false,
     data.parentSku || null, data.tipeStok === 'share' ? 'share' : 'mandiri']
  );

  // createSku bersifat upsert: bila HPP berubah lewat jalur ini (import/pembelian),
  // catat juga agar tidak ada perubahan modal yang terlewat.
  if (rows[0] && Number(data.hargaBaru) > 0) {
    try {
      const { rows: sebelum } = await query(
        'SELECT 1 FROM sku_hpp_change_alert WHERE toko_id = $1 AND sku_id = $2 LIMIT 1',
        [tokoId || DEFAULT_TOKO, rows[0].id]
      );
      // Hanya periksa bila SKU sudah pernah ada (bukan SKU baru).
      if (sebelum.length > 0 || Number(data.hargaModalLama) > 0) {
        const lama = Number(data.hargaModalLama || 0);
        const baru = Number(rows[0].harga_beli_baru || 0);
        if (lama > 0 && lama !== baru) {
          const { catatPerubahanHpp } = await import('./skuHppAlertService');
          await catatPerubahanHpp(
            {
              skuId: rows[0].id,
              sku: rows[0].sku,
              nama: rows[0].nama,
              hppLama: lama,
              hppBaru: baru,
              hargaJual: Number(rows[0].harga_jual || 0),
              sumber: 'import',
            },
            tokoId || DEFAULT_TOKO
          );
        }
      }
    } catch (err: any) {
      console.error('Gagal mencatat perubahan HPP (createSku):', err?.message);
    }
  }

  return mapRow(rows[0]);
}

/**
 * Update stok satu SKU secara atomik.
 * - `{ stok }`   → nilai mutlak
 * - `{ delta }`  → stok = stok + delta (dihitung DB, aman dari lost update)
 * `key` boleh berupa kode SKU atau UUID (id).
 * Mengembalikan null bila SKU tidak ada di toko tersebut.
 */
export async function updateStokSku(
  key: string,
  change: { stok?: number; delta?: number },
  tokoId?: string,
): Promise<{ id: string; sku: string; stok: number } | null> {
  const owner = tokoId || DEFAULT_TOKO;
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key);
  const where = isUuid ? 'toko_id = $1 AND id = $2' : 'toko_id = $1 AND sku = $2';

  let rows: any[] = [];
  if (change.stok !== undefined) {
    const res = await query(
      `UPDATE sku_master SET stok = $3, updated_at = NOW()
        WHERE ${where} RETURNING id, sku, stok`,
      [owner, key, Math.max(0, Math.trunc(Number(change.stok) || 0))],
    );
    rows = res.rows;
  } else if (change.delta !== undefined) {
    const res = await query(
      `UPDATE sku_master SET stok = GREATEST(0, stok + $3::int), updated_at = NOW()
        WHERE ${where} RETURNING id, sku, stok`,
      [owner, key, Math.trunc(Number(change.delta) || 0)],
    );
    rows = res.rows;
  }
  if (!rows[0]) return null;
  return { id: rows[0].id, sku: rows[0].sku, stok: Number(rows[0].stok || 0) };
}

export async function updateSku(id: string, data: Partial<SkuItem>, tokoId?: string): Promise<SkuItem | null> {
  const owner = tokoId || DEFAULT_TOKO;
  const existing = await queryRow('SELECT * FROM sku_master WHERE id = $1 AND toko_id = $2', [id, owner]);
  if (!existing) return null;

  // Ganti kode SKU (mode ubah SKU Produksi) tidak boleh bentrok dengan SKU lain.
  // Dicek lebih dulu supaya pesannya jelas, bukan error constraint dari DB.
  const kodeBaru = typeof data.sku === 'string' ? data.sku.trim() : '';
  if (kodeBaru && kodeBaru.toUpperCase() !== String(existing.sku || '').toUpperCase()) {
    const bentrok = await queryRow(
      'SELECT id FROM sku_master WHERE toko_id = $1 AND UPPER(sku) = UPPER($2) AND id <> $3 LIMIT 1',
      [owner, kodeBaru, id]
    );
    if (bentrok) {
      const err: any = new Error(`SKU "${kodeBaru}" sudah dipakai SKU lain. Gunakan kode berbeda.`);
      err.code = 'SKU_DUPLIKAT';
      throw err;
    }
  }

  const sets: string[] = []; const vals: any[] = []; let i = 1;
  const add = (col: string, val: any) => { sets.push(`${col} = $${i++}`); vals.push(val); };
  if (data.sku !== undefined) add('sku', data.sku); if (data.nama !== undefined) add('nama', data.nama);
  if (data.grade !== undefined) add('grade', data.grade); if (data.kodeSupplierVarian !== undefined) add('kode_supplier_varian', data.kodeSupplierVarian);
  if (data.statusEditGambar !== undefined) add('status_edit_gambar', data.statusEditGambar); if (data.statusUploadToko !== undefined) add('status_upload_toko', data.statusUploadToko);
  if (data.supplier !== undefined) add('supplier', data.supplier); if (data.kategori !== undefined) add('kategori', data.kategori);
  if (data.subKategori !== undefined) add('sub_kategori', data.subKategori);
  if (data.satuan !== undefined) add('satuan', data.satuan); if (data.hargaModalLama !== undefined) add('harga_modal_lama', data.hargaModalLama);
  if (data.hargaBaru !== undefined) add('harga_beli_baru', data.hargaBaru); if (data.hargaJual !== undefined) add('harga_jual', data.hargaJual);
  if (data.diskonPersen !== undefined) add('diskon_persen', data.diskonPersen); if (data.hargaDiskon !== undefined) add('harga_diskon', data.hargaDiskon);
  if (data.stok !== undefined) add('stok', data.stok); if (data.minStok !== undefined) add('min_stok', data.minStok);
  if (data.aktif !== undefined) add('aktif', data.aktif); if (data.perubahanHargaBeli !== undefined) add('perubahan_harga_beli', data.perubahanHargaBeli);
  if (data.videoKonten !== undefined) add('video_konten', data.videoKonten); if (data.gambarToko !== undefined) add('gambar_toko', data.gambarToko);
  if (data.paketBesar !== undefined) add('paket_besar', data.paketBesar);
  if (data.parentSku !== undefined) add('parent_sku', data.parentSku || null);
  if (data.tipeStok !== undefined) add('tipe_stok', data.tipeStok === 'share' ? 'share' : 'mandiri');
  if (sets.length === 0) return mapRow(existing);
  vals.push(id);
  const { rows } = await query(`UPDATE sku_master SET ${sets.join(', ')}, updated_at=NOW() WHERE id = $${i} RETURNING *`, vals);

  // Deteksi perubahan HPP → catat agar harga jual / laba MP ditinjau ulang.
  if (rows[0] && data.hargaBaru !== undefined) {
    const lama = Number(existing.harga_beli_baru || 0);
    const baru = Number(rows[0].harga_beli_baru || 0);
    if (lama !== baru && baru > 0) {
      try {
        const { catatPerubahanHpp } = await import('./skuHppAlertService');
        await catatPerubahanHpp(
          {
            skuId: rows[0].id,
            sku: rows[0].sku,
            nama: rows[0].nama,
            hppLama: lama,
            hppBaru: baru,
            hargaJual: Number(rows[0].harga_jual || 0),
            sumber: 'master-sku',
          },
          tokoId || DEFAULT_TOKO
        );
      } catch (err: any) {
        console.error('Gagal mencatat perubahan HPP:', err?.message);
      }
    }
  }

  return rows[0] ? mapRow(rows[0]) : null;
}

export async function deleteSku(id: string, tokoId?: string): Promise<boolean> {
  const owner = tokoId || DEFAULT_TOKO;

  // Guard: SKU yang masih dipakai sebagai komponen bahan SKU produksi lain tidak boleh
  // dihapus — HPP produksi akan kehilangan acuan harga.
  const dipakai = await queryRow(
    `SELECT sm.sku AS sku_induk, COUNT(*)::int AS jumlah
       FROM sku_komponen k
       JOIN sku_master sm ON sm.id = k.sku_olahan_id
      WHERE k.toko_id = $1 AND k.komponen_sku_id = $2
      GROUP BY sm.sku
      ORDER BY sm.sku
      LIMIT 1`,
    [owner, id]
  );
  if (dipakai) {
    const err: any = new Error(
      `SKU ini dipakai sebagai bahan SKU produksi "${dipakai.sku_induk}". ` +
      'Hapus komponennya lebih dulu.'
    );
    err.code = 'SKU_DIPAKAI_BAHAN';
    throw err;
  }

  const { rowCount } = await query('DELETE FROM sku_master WHERE id = $1 AND toko_id = $2', [id, owner]);
  return (rowCount || 0) > 0;
}

export async function bulkUpsertSku(items: Omit<SkuItem, 'id'>[], tokoId?: string): Promise<SkuItem[]> {
  const out: SkuItem[] = [];
  for (const item of items) out.push(await createSku(item, tokoId));
  return out;
}
