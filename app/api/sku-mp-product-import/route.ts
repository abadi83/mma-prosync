import { NextResponse } from 'next/server';
import { AUTH_COOKIE, verifyAuthToken } from '@/app/lib/authToken';
import { importProdukMarketplace } from '@/app/services/skuMpProductImportService';

export const dynamic = 'force-dynamic';
const json = (data: any, status = 200) => NextResponse.json(data, { status });

function getPayload(request: Request) {
  const cookieHeader = request.headers.get('cookie') || '';
  const token = cookieHeader.match(new RegExp(`(?:^|;\\s*)${AUTH_COOKIE}=([^;]*)`))?.[1];
  return verifyAuthToken(token);
}

const MAX_ROWS = 5000;

/**
 * POST /api/sku-mp-product-import
 * Body: { tokoMpId: string, rows: string[][] }
 *
 * Mengimpor produk marketplace untuk satu toko:
 * cocokkan SKU -> upsert sku_toko_listing (harga real, fee toko, laba).
 * Baris spreadsheet di-parse di browser (XLSX), server hanya menerima matriks teks.
 */
export async function POST(request: Request) {
  try {
    const payload = getPayload(request);
    if (!payload) return json({ error: 'Sesi berakhir. Silakan login ulang.' }, 401);

    const body = await request.json();
    const tokoMpId = String(body?.tokoMpId || '').trim();
    const rows = body?.rows;

    if (!tokoMpId) return json({ error: 'Toko marketplace wajib dipilih.' }, 400);
    if (!Array.isArray(rows) || rows.length < 2) return json({ error: 'File tidak berisi data produk.' }, 400);
    if (rows.length > MAX_ROWS) return json({ error: `Maksimal ${MAX_ROWS} baris per unggah.` }, 400);
    if (rows.some(r => !Array.isArray(r))) return json({ error: 'Format baris tidak valid.' }, 400);

    const hasil = await importProdukMarketplace(
      rows.map(r => r.map((c: any) => String(c ?? ''))),
      tokoMpId,
      payload.tokoId,
      { namaFile: String(body?.namaFile || '').slice(0, 255), oleh: String(body?.oleh || (payload as any)?.username || '').slice(0, 255) }
    );
    return json({ success: true, hasil });
  } catch (err: any) {
    console.error('POST /api/sku-mp-product-import error:', err?.message);
    return json({ error: err?.message || 'Gagal mengimpor produk marketplace' }, 500);
  }
}
