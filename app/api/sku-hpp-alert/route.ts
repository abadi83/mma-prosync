import { NextResponse } from 'next/server';
import { AUTH_COOKIE, verifyAuthToken } from '@/app/lib/authToken';
import { getHppAlert, hitungAlert, selesaikanAlert } from '@/app/services/skuHppAlertService';

export const dynamic = 'force-dynamic';
const json = (data: any, status = 200) => NextResponse.json(data, { status });

function getPayload(request: Request) {
  const cookieHeader = request.headers.get('cookie') || '';
  const token = cookieHeader.match(new RegExp(`(?:^|;\\s*)${AUTH_COOKIE}=([^;]*)`))?.[1];
  return verifyAuthToken(token);
}

/**
 * GET /api/sku-hpp-alert
 *   default        -> daftar perubahan HPP yang belum ditinjau
 *   ?ringkas=1     -> jumlah (total/naik/turun)
 *   ?semua=1       -> termasuk yang sudah selesai
 */
export async function GET(request: Request) {
  try {
    const payload = getPayload(request);
    if (!payload) return json({ error: 'Sesi berakhir. Silakan login ulang.' }, 401);

    const { searchParams } = new URL(request.url);
    if (searchParams.get('ringkas') === '1') {
      return json(await hitungAlert(payload.tokoId));
    }
    const semua = searchParams.get('semua') === '1';
    return json(await getHppAlert(payload.tokoId, !semua));
  } catch (err: any) {
    console.error('GET /api/sku-hpp-alert error:', err?.message);
    return json({ error: 'Gagal memuat perubahan HPP' }, 500);
  }
}

/** POST /api/sku-hpp-alert — tandai sudah ditinjau. Body: { ids: string[] } */
export async function POST(request: Request) {
  try {
    const payload = getPayload(request);
    if (!payload) return json({ error: 'Sesi berakhir. Silakan login ulang.' }, 401);

    const body = await request.json();
    const ids = Array.isArray(body?.ids) ? body.ids.map(String) : [];
    if (ids.length === 0) return json({ error: 'ids wajib diisi.' }, 400);

    const jumlah = await selesaikanAlert(ids, payload.tokoId);
    return json({ success: true, ditandai: jumlah });
  } catch (err: any) {
    console.error('POST /api/sku-hpp-alert error:', err?.message);
    return json({ error: 'Gagal menandai selesai' }, 500);
  }
}
