import { query } from '@/lib/db';

const DEFAULT_TOKO = process.env.DEFAULT_TOKO_ID || 'a0a0a0a0-0000-0000-0000-000000000001';

export interface UploadLog {
  id: string;
  tokoMpId: string;
  marketplace: string;
  tokoNama: string;
  namaFile: string;
  totalBaris: number;
  cocok: number;
  tersimpan: number;
  tidakCocok: number;
  tersimpanTidakCocok: number;
  dilewati: number;
  gagal: number;
  viaInduk: number;
  dilewatiVarian: number;
  rugi: number;
  tanpaHpp: number;
  barisHeader: number | null;
  feePersen: number;
  feeNominal: number;
  pajakPersen: number;
  operasionalPersen: number;
  targetMargin: number;
  oleh: string;
  createdAt: string;
}

function mapRow(r: any): UploadLog {
  return {
    id: r.id,
    tokoMpId: r.toko_mp_id || '',
    marketplace: r.marketplace || '',
    tokoNama: r.toko_nama || '',
    namaFile: r.nama_file || '',
    totalBaris: Number(r.total_baris || 0),
    cocok: Number(r.cocok || 0),
    tersimpan: Number(r.tersimpan || 0),
    tidakCocok: Number(r.tidak_cocok || 0),
    tersimpanTidakCocok: Number(r.tersimpan_tidak_cocok || 0),
    dilewati: Number(r.dilewati || 0),
    gagal: Number(r.gagal || 0),
    viaInduk: Number(r.via_induk || 0),
    dilewatiVarian: Number(r.dilewati_varian || 0),
    rugi: Number(r.rugi || 0),
    tanpaHpp: Number(r.tanpa_hpp || 0),
    barisHeader: r.baris_header === null || r.baris_header === undefined ? null : Number(r.baris_header),
    feePersen: Number(r.fee_persen || 0),
    feeNominal: Number(r.fee_nominal || 0),
    pajakPersen: Number(r.pajak_persen || 0),
    operasionalPersen: Number(r.operasional_persen || 0),
    targetMargin: Number(r.target_margin || 0),
    oleh: r.oleh || '',
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : '',
  };
}

export interface CatatUploadInput {
  tokoMpId: string;
  marketplace: string;
  tokoNama: string;
  namaFile?: string;
  totalBaris: number;
  cocok: number;
  tersimpan: number;
  tidakCocok: number;
  tersimpanTidakCocok: number;
  dilewati: number;
  gagal: number;
  viaInduk: number;
  dilewatiVarian: number;
  rugi: number;
  tanpaHpp: number;
  barisHeader?: number;
  feePersen: number;
  feeNominal: number;
  pajakPersen: number;
  operasionalPersen: number;
  targetMargin: number;
  oleh?: string;
}

/** Catat satu kali upload produk marketplace. */
export async function catatUpload(data: CatatUploadInput, tokoId?: string): Promise<UploadLog> {
  const { rows } = await query(
    `INSERT INTO sku_mp_upload_log
       (toko_id, toko_mp_id, marketplace, toko_nama, nama_file,
        total_baris, cocok, tersimpan, tidak_cocok, tersimpan_tidak_cocok,
        dilewati, gagal, via_induk, dilewati_varian, rugi, tanpa_hpp, baris_header,
        fee_persen, fee_nominal, pajak_persen, operasional_persen, target_margin, oleh)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)
     RETURNING *`,
    [
      tokoId || DEFAULT_TOKO, data.tokoMpId, data.marketplace, data.tokoNama, data.namaFile || '',
      data.totalBaris, data.cocok, data.tersimpan, data.tidakCocok, data.tersimpanTidakCocok,
      data.dilewati, data.gagal, data.viaInduk, data.dilewatiVarian, data.rugi, data.tanpaHpp,
      data.barisHeader ?? null,
      data.feePersen, data.feeNominal, data.pajakPersen, data.operasionalPersen, data.targetMargin,
      data.oleh || '',
    ]
  );
  return mapRow(rows[0]);
}

/** Riwayat upload terbaru (default 100). */
export async function getRiwayatUpload(tokoId?: string, limit = 100): Promise<UploadLog[]> {
  const { rows } = await query(
    `SELECT * FROM sku_mp_upload_log WHERE toko_id = $1 ORDER BY created_at DESC LIMIT $2`,
    [tokoId || DEFAULT_TOKO, Math.min(Math.max(1, limit), 500)]
  );
  return rows.map(mapRow);
}

/**
 * Status per toko marketplace: kapan terakhir upload + berapa kali.
 * Dipakai untuk melihat toko mana yang belum pernah di-upload.
 */
export async function getStatusPerToko(tokoId?: string): Promise<Array<{
  tokoMpId: string; marketplace: string; tokoNama: string;
  jumlahUpload: number; uploadTerakhir: string; listingAktif: number; totalTersimpan: number;
}>> {
  const { rows } = await query(
    `SELECT t.id AS toko_mp_id, t.marketplace, t.nama AS toko_nama,
            COALESCE(l.jumlah, 0)::int          AS jumlah_upload,
            l.terakhir,
            COALESCE(s.listing, 0)::int         AS listing_aktif,
            COALESCE(l.total, 0)::int           AS total_tersimpan
       FROM marketplace_toko t
       LEFT JOIN (
         SELECT toko_mp_id, COUNT(*) AS jumlah, MAX(created_at) AS terakhir, SUM(tersimpan) AS total
           FROM sku_mp_upload_log WHERE toko_id = $1 GROUP BY toko_mp_id
       ) l ON l.toko_mp_id = t.id
       LEFT JOIN (
         SELECT toko_mp_id, COUNT(*) AS listing
           FROM sku_toko_listing WHERE toko_id = $1 AND tayang = TRUE GROUP BY toko_mp_id
       ) s ON s.toko_mp_id = t.id
      WHERE t.toko_id = $1
      ORDER BY t.marketplace, t.nama`,
    [tokoId || DEFAULT_TOKO]
  );
  return rows.map(r => ({
    tokoMpId: r.toko_mp_id,
    marketplace: r.marketplace || '',
    tokoNama: r.toko_nama || '',
    jumlahUpload: Number(r.jumlah_upload || 0),
    uploadTerakhir: r.terakhir ? new Date(r.terakhir).toISOString() : '',
    listingAktif: Number(r.listing_aktif || 0),
    totalTersimpan: Number(r.total_tersimpan || 0),
  }));
}
