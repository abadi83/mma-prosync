import pool, { query } from '@/lib/db';
import { todayLocal } from '@/app/lib/dateLocal';

/**
 * Service stok opname.
 *
 * Kenapa terpisah dari bulkUpsertSku?
 * - bulkUpsertSku (POST /api/sku-master) menulis SELURUH katalog satu per satu
 *   hanya untuk mengubah stok 1 SKU. Opname butuh UPDATE per SKU yang cepat.
 * - Hasil opname dicatat permanen (baseline sistem vs fisik) supaya selisihnya
 *   tidak hilang setelah stok master diperbarui.
 */

const DEFAULT_TOKO = process.env.DEFAULT_TOKO_ID || 'a0a0a0a0-0000-0000-0000-000000000001';

export interface OpnameEntryInput {
  sku: string;
  stokFisik: number;
  keterangan?: string;
}

export interface OpnameResult {
  sku: string;
  nama: string;
  stokSistem: number;
  stokFisik: number;
  selisih: number;
  nilaiSelisih: number;
  /** false = SKU tidak ditemukan di sku_master toko ini (stok tidak diubah). */
  ditemukan: boolean;
  /** false = fisik sama dengan stok sistem → tidak ada yang perlu diubah. */
  berubah: boolean;
}

export interface OpnameSesi {
  id: string;
  tanggal: string;
  keterangan: string;
  totalSku: number;
  totalSelisih: number;
  createdAt: string;
  items: OpnameResult[];
}

function mapItem(r: any): OpnameResult {
  const sistem = Number(r.stok_sistem || 0);
  const fisik = Number(r.stok_fisik || 0);
  return {
    sku: r.sku,
    nama: r.nama || '',
    stokSistem: sistem,
    stokFisik: fisik,
    selisih: Number(r.selisih || 0),
    nilaiSelisih: Number(r.nilai_selisih || 0),
    ditemukan: true,
    berubah: sistem !== fisik,
  };
}

/** Normalisasi input dari body request; duplikat SKU → entri terakhir menang. */
export function normalizeEntries(input: unknown): OpnameEntryInput[] {
  const list = Array.isArray(input) ? input : [];
  const map = new Map<string, OpnameEntryInput>();
  for (const raw of list) {
    const sku = String((raw as any)?.sku || '').trim();
    if (!sku) continue;
    const n = Number((raw as any)?.stokFisik);
    if (!Number.isFinite(n) || n < 0) continue;
    map.set(sku, {
      sku,
      stokFisik: Math.floor(n),
      keterangan: String((raw as any)?.keterangan || '').slice(0, 255),
    });
  }
  return Array.from(map.values());
}


/**
 * Terapkan hasil opname: UPDATE stok per SKU + simpan sesi & rinciannya.
 * Semua dalam satu transaksi — kalau satu baris gagal, stok tidak berubah
 * setengah jalan (bug lama: bulk upsert tanpa transaksi).
 */
export async function terapkanOpname(
  entries: OpnameEntryInput[],
  opts: { tokoId?: string; keterangan?: string; tanggal?: string } = {},
): Promise<{ sesiId: string; hasil: OpnameResult[] }> {
  const tokoId = opts.tokoId || DEFAULT_TOKO;
  if (entries.length === 0) return { sesiId: '', hasil: [] };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows: skuRows } = await client.query(
      `SELECT id, sku, nama, stok,
              COALESCE(NULLIF(harga_beli_baru, 0), NULLIF(harga_modal_lama, 0), 0) AS hpp
         FROM sku_master
        WHERE toko_id = $1 AND sku = ANY($2::text[])
        FOR UPDATE`,
      [tokoId, entries.map(e => e.sku)],
    );
    const skuMap = new Map<string, any>(skuRows.map((r: any) => [String(r.sku), r]));

    const hasil: OpnameResult[] = [];
    const hppMap = new Map<string, number>();
    for (const entry of entries) {
      const row = skuMap.get(entry.sku);
      if (!row) {
        // SKU tidak ada di master → jangan tandai "tersimpan" palsu
        hasil.push({
          sku: entry.sku, nama: '', stokSistem: 0, stokFisik: entry.stokFisik,
          selisih: 0, nilaiSelisih: 0, ditemukan: false, berubah: false,
        });
        continue;
      }
      const stokSistem = Number(row.stok || 0);
      const selisih = entry.stokFisik - stokSistem;
      const hpp = Number(row.hpp || 0);
      if (selisih !== 0) {
        await client.query(
          'UPDATE sku_master SET stok = $3, updated_at = NOW() WHERE toko_id = $1 AND id = $2',
          [tokoId, row.id, entry.stokFisik],
        );
      }
      hppMap.set(entry.sku, hpp);
      hasil.push({
        sku: entry.sku,
        nama: row.nama || '',
        stokSistem,
        stokFisik: entry.stokFisik,
        selisih,
        nilaiSelisih: selisih * hpp,
        ditemukan: true,
        berubah: selisih !== 0,
      });
    }

    const diterapkan = hasil.filter(h => h.ditemukan);
    const totalSelisih = diterapkan.reduce((s, h) => s + h.selisih, 0);
    const tanggal = opts.tanggal || todayLocal();

    const { rows: sesiRows } = await client.query(
      `INSERT INTO stok_opname_sesi (toko_id, tanggal, keterangan, total_sku, total_selisih)
       VALUES ($1, $2::date, $3, $4, $5) RETURNING id`,
      [tokoId, tanggal, String(opts.keterangan || '').slice(0, 255), diterapkan.length, totalSelisih],
    );
    const sesiId = sesiRows[0].id as string;

    for (const h of diterapkan) {
      await client.query(
        `INSERT INTO stok_opname_item
           (sesi_id, toko_id, sku, nama, stok_sistem, stok_fisik, selisih, hpp, nilai_selisih, keterangan)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          sesiId, tokoId, h.sku, h.nama, h.stokSistem, h.stokFisik, h.selisih,
          hppMap.get(h.sku) || 0, h.nilaiSelisih,
          entries.find(e => e.sku === h.sku)?.keterangan || '',
        ],
      );
    }

    await client.query('COMMIT');
    return { sesiId, hasil };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Riwayat sesi opname (terbaru dulu) beserta rinciannya. */
export async function getOpnameSesi(tokoId?: string, limit = 20): Promise<OpnameSesi[]> {
  const tid = tokoId || DEFAULT_TOKO;
  const { rows: sesiRows } = await query(
    `SELECT id, to_char(tanggal, 'YYYY-MM-DD') AS tanggal, keterangan,
            total_sku, total_selisih, created_at
       FROM stok_opname_sesi
      WHERE toko_id = $1
      ORDER BY tanggal DESC, created_at DESC
      LIMIT $2`,
    [tid, Math.min(Math.max(limit, 1), 100)],
  );
  if (sesiRows.length === 0) return [];

  const ids = sesiRows.map((r: any) => r.id);
  const { rows: itemRows } = await query(
    `SELECT sesi_id, sku, nama, stok_sistem, stok_fisik, selisih, nilai_selisih, keterangan
       FROM stok_opname_item
      WHERE sesi_id = ANY($1::uuid[])
      ORDER BY nama, sku`,
    [ids],
  );
  const bySesi = new Map<string, OpnameResult[]>();
  for (const r of itemRows as any[]) {
    const list = bySesi.get(r.sesi_id) || [];
    list.push(mapItem(r));
    bySesi.set(r.sesi_id, list);
  }

  return sesiRows.map((r: any) => ({
    id: r.id,
    tanggal: r.tanggal,
    keterangan: r.keterangan || '',
    totalSku: Number(r.total_sku || 0),
    totalSelisih: Number(r.total_selisih || 0),
    createdAt: r.created_at,
    items: bySesi.get(r.id) || [],
  }));
}
