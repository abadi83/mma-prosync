import { query, queryRow } from '@/lib/db';

export interface TokoItem { id: string; nama: string; marketplace: string; link: string; persenFee: number; feeNominal: number; feeLain: number; targetMargin: number; pajakPersen: number; operasionalPersen: number; }

const DEFAULT_TOKO = process.env.DEFAULT_TOKO_ID || 'a0a0a0a0-0000-0000-0000-000000000001';

function mapRow(row: any): TokoItem {
  return {
    id: row.id,
    nama: row.nama,
    marketplace: row.marketplace,
    link: row.link || '',
    persenFee: Number(row.persen_fee || 0),
    feeNominal: Number(row.fee_nominal || 0),
    feeLain: Number(row.fee_lain || 0),
    targetMargin: Number(row.target_margin_persen || 0),
    pajakPersen: Number(row.pajak_persen || 0),
    operasionalPersen: Number(row.operasional_persen || 0),
  };
}

export async function getMarketplaceToko(tokoId?: string): Promise<TokoItem[]> {
  const { rows } = await query(
    'SELECT id, nama, marketplace, link, persen_fee, fee_nominal, fee_lain, target_margin_persen, pajak_persen, operasional_persen FROM marketplace_toko WHERE toko_id = $1 ORDER BY nama',
    [tokoId || DEFAULT_TOKO]
  );
  return rows.map(mapRow);
}

export async function createMarketplaceToko(data: Omit<TokoItem, 'id'>, tokoId?: string): Promise<TokoItem> {
  const { rows } = await query(
    'INSERT INTO marketplace_toko (toko_id, nama, marketplace, link, persen_fee, fee_nominal, fee_lain, target_margin_persen, pajak_persen, operasional_persen) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *',
    [tokoId || DEFAULT_TOKO, data.nama, data.marketplace, data.link || '',
     data.persenFee || 0, data.feeNominal || 0, data.feeLain || 0, data.targetMargin || 0, data.pajakPersen || 0, data.operasionalPersen || 0]
  );
  return mapRow(rows[0]);
}

export async function updateMarketplaceToko(id: string, data: Partial<TokoItem>, tokoId?: string): Promise<TokoItem | null> {
  const existing = await queryRow('SELECT * FROM marketplace_toko WHERE id = $1 AND toko_id = $2', [id, tokoId || DEFAULT_TOKO]);
  if (!existing) return null;
  const sets: string[] = []; const vals: any[] = []; let i = 1;
  const add = (col: string, val: any) => { sets.push(`${col} = $${i++}`); vals.push(val); };
  if (data.nama !== undefined) add('nama', data.nama); if (data.marketplace !== undefined) add('marketplace', data.marketplace);
  if (data.link !== undefined) add('link', data.link); if (data.persenFee !== undefined) add('persen_fee', data.persenFee);
  if (data.feeNominal !== undefined) add('fee_nominal', data.feeNominal);
  if (data.feeLain !== undefined) add('fee_lain', data.feeLain);
  if (data.targetMargin !== undefined) add('target_margin_persen', data.targetMargin);
  if (data.pajakPersen !== undefined) add('pajak_persen', data.pajakPersen);
  if (data.operasionalPersen !== undefined) add('operasional_persen', data.operasionalPersen);
  if (sets.length === 0) return mapRow(existing);
  vals.push(id);
  const { rows } = await query(`UPDATE marketplace_toko SET ${sets.join(', ')} WHERE id = $${i} RETURNING *`, vals);

  // Setelan biaya berubah → hitung ulang listing lama agar laba & margin konsisten.
  const biayaBerubah = ['persenFee', 'feeNominal', 'feeLain', 'targetMargin', 'pajakPersen', 'operasionalPersen']
    .some(k => (data as any)[k] !== undefined);
  if (biayaBerubah && rows[0]) {
    try {
      const { hitungUlangListing } = await import('./skuTokoListingService');
      await hitungUlangListing(id, tokoId || DEFAULT_TOKO);
    } catch (err: any) {
      console.error('Gagal hitung ulang listing setelah ubah setelan toko:', err?.message);
    }
  }

  return rows[0] ? mapRow(rows[0]) : null;
}

export async function deleteMarketplaceToko(id: string, tokoId?: string): Promise<boolean> {
  const { rowCount } = await query('DELETE FROM marketplace_toko WHERE id = $1 AND toko_id = $2', [id, tokoId || DEFAULT_TOKO]);
  return (rowCount || 0) > 0;
}
