import { NextResponse } from 'next/server';
import { AUTH_COOKIE, verifyAuthToken } from '@/app/lib/authToken';
import { getTidakCocok, ringkasTidakCocok, hapusTidakCocok } from '@/app/services/skuMpTidakCocokService';

export const dynamic = 'force-dynamic';
const json = (data: any, status = 200) => NextResponse.json(data, { status });

function getPayload(request: Request) {
  const cookieHeader = request.headers.get('cookie') || '';
  const token = cookieHeader.match(new RegExp(`(?:^|;\\s*)${AUTH_COOKIE}=([^;]*)`))?.[1];
  return verifyAuthToken(token);
}

/**
 * GET /api/sku-mp-tidak-cocok
 *   default       -> daftar SKU MP yang belum ada di Master SKU
 *   ?ringkas=1    -> jumlah per toko marketplace
 *   ?tokoMpId=<id>-> filter satu toko
 */
export async function GET(request: Request) {
  try {
    const payload = getPayload(request);
    if (!payload) return json({ error: 'Sesi berakhir. Silakan login ulang.' }, 401);

    const { searchParams } = new URL(request.url);
    if (searchParams.get('ringkas') === '1') {
      return json(await ringkasTidakCocok(payload.tokoId));
    }
    return json(await getTidakCocok(payload.tokoId, searchParams.get('tokoMpId') || undefined));
  } catch (err: any) {
    console.error('GET /api/sku-mp-tidak-cocok error:', err?.message);
    return json({ error: 'Gagal memuat SKU MP yang belum terdaftar' }, 500);
  }
}

/** DELETE /api/sku-mp-tidak-cocok?id=<uuid> — abaikan satu SKU. */
export async function DELETE(request: Request) {
  try {
    const payload = getPayload(request);
    if (!payload) return json({ error: 'Sesi berakhir. Silakan login ulang.' }, 401);

    const id = new URL(request.url).searchParams.get('id');
    if (!id) return json({ error: 'id wajib diisi.' }, 400);

    const ok = await hapusTidakCocok(id, payload.tokoId);
    if (!ok) return json({ error: 'Data tidak ditemukan.' }, 404);
    return json({ success: true, deleted: true });
  } catch (err: any) {
    console.error('DELETE /api/sku-mp-tidak-cocok error:', err?.message);
    return json({ error: 'Gagal menghapus' }, 500);
  }
}
