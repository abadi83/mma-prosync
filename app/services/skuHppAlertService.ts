import { query } from '@/lib/db';

const DEFAULT_TOKO = process.env.DEFAULT_TOKO_ID || 'a0a0a0a0-0000-0000-0000-000000000001';

export interface HppAlert {
  id: string;
  skuId: string;
  sku: string;
  nama: string;
  hppLama: number;
  hppBaru: number;
  selisih: number;
  persen: number;
  arah: 'naik' | 'turun';
  hargaJualSaat: number;
  sumber: string;
  selesai: boolean;
  createdAt: string;
}

function mapRow(r: any): HppAlert {
  return {
    id: r.id,
    skuId: r.sku_id,
    sku: r.sku || '',
    nama: r.nama || '',
    hppLama: Number(r.hpp_lama || 0),
    hppBaru: Number(r.hpp_baru || 0),
    selisih: Number(r.selisih || 0),
    persen: Number(r.persen || 0),
    arah: r.arah === 'turun' ? 'turun' : 'naik',
    hargaJualSaat: Number(r.harga_jual_saat || 0),
    sumber: r.sumber || 'pembelian',
    selesai: r.selesai === true,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : '',
  };
}

/**
 * Catat perubahan HPP. Hanya dicatat bila nilainya benar-benar berubah.
 * Idempoten: bila SKU yang sama berubah lagi sebelum ditinjau,
 * baris lama yang belum selesai akan diperbarui (tidak menumpuk).
 */
export async function catatPerubahanHpp(
  data: {
    skuId: string;
    sku: string;
    nama?: string;
    hppLama: number;
    hppBaru: number;
    hargaJual?: number;
    sumber?: string;
  },
  tokoId?: string
): Promise<HppAlert | null> {
  const owner = tokoId || DEFAULT_TOKO;
  const lama = Number(data.hppLama) || 0;
  const baru = Number(data.hppBaru) || 0;
  if (lama === baru) return null;                 // tidak ada perubahan
  if (baru <= 0) return null;                     // HPP kosong bukan perubahan harga

  const selisih = baru - lama;
  const persen = lama > 0 ? (selisih / lama) * 100 : 0;
  const arah = selisih > 0 ? 'naik' : 'turun';

  // Bila masih ada alert terbuka untuk SKU ini, perbarui baris itu saja
  // supaya daftar tidak menumpuk saat pembelian sering terjadi.
  const { rows: terbuka } = await query(
    'SELECT id FROM sku_hpp_change_alert WHERE toko_id = $1 AND sku_id = $2 AND selesai = FALSE LIMIT 1',
    [owner, data.skuId]
  );

  if (terbuka.length > 0) {
    const { rows } = await query(
      `UPDATE sku_hpp_change_alert
          SET sku = $1, hpp_baru = $2, selisih = $3, persen = $4,
              arah = $5, harga_jual_saat = $6, nama = COALESCE(NULLIF($7, ''), nama)
        WHERE id = $8 AND toko_id = $9
        RETURNING *`,
      [data.sku, baru, selisih, persen, arah, Number(data.hargaJual) || 0, data.nama || '', terbuka[0].id, owner]
    );
    return rows[0] ? mapRow(rows[0]) : null;
  }

  const { rows } = await query(
    `INSERT INTO sku_hpp_change_alert
       (toko_id, sku_id, sku, nama, hpp_lama, hpp_baru, selisih, persen, arah, harga_jual_saat, sumber)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     RETURNING *`,
    [
      owner, data.skuId, data.sku, data.nama || '',
      lama, baru, selisih, persen, arah,
      Number(data.hargaJual) || 0, data.sumber || 'pembelian',
    ]
  );
  return rows[0] ? mapRow(rows[0]) : null;
}

/** Daftar perubahan HPP yang belum ditinjau (default 200). */
export async function getHppAlert(tokoId?: string, hanyaBelumSelesai = true, limit = 200): Promise<HppAlert[]> {
  const params: any[] = [tokoId || DEFAULT_TOKO];
  let sql = 'SELECT * FROM sku_hpp_change_alert WHERE toko_id = $1';
  if (hanyaBelumSelesai) sql += ' AND selesai = FALSE';
  params.push(Math.min(Math.max(1, limit), 500));
  sql += ' ORDER BY created_at DESC LIMIT $2';
  const { rows } = await query(sql, params);
  return rows.map(mapRow);
}

/** Tandai alert selesai ditinjau. */
export async function selesaikanAlert(ids: string[], tokoId?: string): Promise<number> {
  const list = (Array.isArray(ids) ? ids : []).filter(Boolean);
  if (list.length === 0) return 0;
  const { rowCount } = await query(
    'UPDATE sku_hpp_change_alert SET selesai = TRUE, selesai_pada = NOW() WHERE toko_id = $1 AND id = ANY($2)',
    [tokoId || DEFAULT_TOKO, list]
  );
  return rowCount || 0;
}

/** Ringkasan jumlah alert belum selesai. */
export async function hitungAlert(tokoId?: string): Promise<{ total: number; naik: number; turun: number }> {
  const { rows } = await query(
    `SELECT COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE arah = 'naik')::int  AS naik,
            COUNT(*) FILTER (WHERE arah = 'turun')::int AS turun
       FROM sku_hpp_change_alert
      WHERE toko_id = $1 AND selesai = FALSE`,
    [tokoId || DEFAULT_TOKO]
  );
  const r = rows[0] || {};
  return { total: Number(r.total || 0), naik: Number(r.naik || 0), turun: Number(r.turun || 0) };
}
