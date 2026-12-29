import { NextResponse } from 'next/server';
import { AUTH_COOKIE, verifyAuthToken } from '@/app/lib/authToken';
import { getRiwayatUpload, getStatusPerToko } from '@/app/services/skuMpUploadLogService';

export const dynamic = 'force-dynamic';
const json = (data: any, status = 200) => NextResponse.json(data, { status });

function getPayload(request: Request) {
  const cookieHeader = request.headers.get('cookie') || '';
  const token = cookieHeader.match(new RegExp(`(?:^|;\\s*)${AUTH_COOKIE}=([^;]*)`))?.[1];
  return verifyAuthToken(token);
}

/**
 * GET /api/sku-mp-upload-log
 *   default      -> riwayat upload terbaru (maks 500)
 *   ?status=1    -> status per toko: kapan terakhir upload, jumlah, listing aktif
 *   ?limit=N     -> batasi jumlah riwayat
 */
export async function GET(request: Request) {
  try {
    const payload = getPayload(request);
    if (!payload) return json({ error: 'Sesi berakhir. Silakan login ulang.' }, 401);

    const { searchParams } = new URL(request.url);
    if (searchParams.get('status') === '1') {
      return json(await getStatusPerToko(payload.tokoId));
    }
    const limit = parseInt(searchParams.get('limit') || '100', 10) || 100;
    return json(await getRiwayatUpload(payload.tokoId, limit));
  } catch (err: any) {
    console.error('GET /api/sku-mp-upload-log error:', err?.message);
    return json({ error: 'Gagal memuat riwayat upload' }, 500);
  }
}
