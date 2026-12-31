import { NextRequest } from 'next/server';
import { terapkanOpname, getOpnameSesi, normalizeEntries } from '@/app/services/stokOpnameService';
import { recordActivities } from '@/app/services/activityService';
import { apiSuccess, apiBadRequest, apiServerError } from '@/app/lib/apiResponse';
import { AUTH_COOKIE, verifyAuthToken } from '@/app/lib/authToken';

export const dynamic = 'force-dynamic';

/** Toko milik sesi login (undefined = DEFAULT_TOKO seperti route lain). */
function tokoSesi(request: Request): string | undefined {
  const cookieHeader = request.headers.get('cookie') || '';
  const token = cookieHeader.match(new RegExp(`(?:^|;\\s*)${AUTH_COOKIE}=([^;]*)`))?.[1];
  return verifyAuthToken(token)?.tokoId || undefined;
}

/** GET /api/stok-opname?limit=20 — riwayat sesi opname + rincian selisih. */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const limit = parseInt(searchParams.get('limit') || '20', 10);
    const data = await getOpnameSesi(tokoSesi(request), Number.isFinite(limit) ? limit : 20);
    return apiSuccess(data);
  } catch {
    return apiServerError('GET /api/stok-opname');
  }
}

/**
 * POST /api/stok-opname
 * Body: { items: [{ sku, stokFisik, keterangan? }], keterangan?, tanggal? }
 * Stok master di-UPDATE per SKU dalam satu transaksi, lalu hasilnya dicatat
 * sebagai satu sesi opname (audit + rekap selisih permanen).
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const entries = normalizeEntries(body?.items ?? body?.entries);
    if (entries.length === 0) {
      return apiBadRequest('Tidak ada SKU valid untuk disimpan (sku & stokFisik >= 0 wajib).');
    }

    const tokoId = body?.toko_id ?? tokoSesi(request);
    const { sesiId, hasil } = await terapkanOpname(entries, {
      tokoId,
      keterangan: body?.keterangan,
      tanggal: body?.tanggal,
    });

    // Audit trail (KPI) — opname tidak memicu notifikasi (lihat activityService)
    try {
      const username = request.cookies.get('user_pegawai_id')?.value || request.cookies.get('user_name')?.value || 'unknown';
      const namaUser = request.cookies.get('user_name')?.value || username;
      const diterapkan = hasil.filter(h => h.ditemukan);
      const totalSelisih = diterapkan.reduce((s, h) => s + h.selisih, 0);
      const nilaiSelisih = diterapkan.reduce((s, h) => s + h.nilaiSelisih, 0);
      await recordActivities([{
        modul: 'stok',
        aksi: 'opname',
        refLabel: `${diterapkan.length} SKU`,
        detail: { sesiId, totalSku: diterapkan.length, totalSelisih, nilaiSelisih },
      }], { username, namaUser }, tokoId);
    } catch {}

    return apiSuccess({
      success: true,
      sesiId,
      hasil,
      totalSku: hasil.filter(h => h.ditemukan).length,
      totalSelisih: hasil.reduce((s, h) => s + h.selisih, 0),
      nilaiSelisih: hasil.reduce((s, h) => s + h.nilaiSelisih, 0),
      tidakDitemukan: hasil.filter(h => !h.ditemukan).map(h => h.sku),
    });
  } catch (err: any) {
    // Tabel belum dimigrasi → beri pesan yang jelas, bukan 500 generik.
    if (err?.code === '42P01') {
      return apiBadRequest('Tabel stok opname belum ada. Jalankan migrations/051_create_stok_opname.sql dulu.');
    }
    return apiServerError('POST /api/stok-opname');
  }
}
