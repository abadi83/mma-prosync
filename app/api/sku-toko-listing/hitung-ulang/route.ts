import { NextResponse } from 'next/server';
import { AUTH_COOKIE, verifyAuthToken } from '@/app/lib/authToken';
import { hitungUlangListing } from '@/app/services/skuTokoListingService';

export const dynamic = 'force-dynamic';
const json = (data: any, status = 200) => NextResponse.json(data, { status });

function getPayload(request: Request) {
  const cookieHeader = request.headers.get('cookie') || '';
  const token = cookieHeader.match(new RegExp(`(?:^|;\\s*)${AUTH_COOKIE}=([^;]*)`))?.[1];
  return verifyAuthToken(token);
}

const isAdmin = (roles: string[] | undefined) => Array.isArray(roles) && roles.includes('admin');

/**
 * POST /api/sku-toko-listing/hitung-ulang
 * Hitung ulang fee, laba, margin semua listing memakai setelan toko terkini.
 * Body opsional: { tokoMpId } untuk membatasi satu toko.
 */
export async function POST(request: Request) {
  try {
    const payload = getPayload(request);
    if (!payload) return json({ error: 'Sesi berakhir. Silakan login ulang.' }, 401);
    if (!isAdmin(payload.roles)) return json({ error: 'Hanya admin yang bisa menghitung ulang.' }, 403);

    let tokoMpId: string | undefined;
    try {
      const body = await request.json();
      tokoMpId = body?.tokoMpId ? String(body.tokoMpId) : undefined;
    } catch { /* body kosong = semua toko */ }

    const jumlah = await hitungUlangListing(tokoMpId, payload.tokoId);
    return json({ success: true, diperbarui: jumlah });
  } catch (err: any) {
    console.error('POST /api/sku-toko-listing/hitung-ulang error:', err?.message);
    return json({ error: 'Gagal menghitung ulang listing' }, 500);
  }
}
