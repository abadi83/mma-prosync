import { getKategoriSub, simpanKategoriSub } from '@/app/services/kategoriSubService';
import { apiSuccess, apiBadRequest, apiServerError } from '@/app/lib/apiResponse';
import { AUTH_COOKIE, verifyAuthToken } from '@/app/lib/authToken';

export const dynamic = 'force-dynamic';

/** Toko milik sesi login (undefined = pakai DEFAULT_TOKO seperti endpoint lain). */
function tokoSesi(request: Request): string | undefined {
  try {
    const cookieHeader = request.headers.get('cookie') || '';
    const token = cookieHeader.match(new RegExp(`(?:^|;\\s*)${AUTH_COOKIE}=([^;]*)`))?.[1];
    return verifyAuthToken(token)?.tokoId || undefined;
  } catch {
    return undefined;
  }
}

/**
 * GET /api/kategori-sub
 * Daftar kategori beserta sub kategorinya (sumber dropdown di form Master SKU).
 */
export async function GET(request: Request) {
  try {
    return apiSuccess(await getKategoriSub(tokoSesi(request)));
  } catch {
    return apiServerError('GET /api/kategori-sub');
  }
}

/**
 * PUT /api/kategori-sub  { kategori: [{ kode, nama, sub: [{ kode, nama }] }] }
 * Mengganti seluruh daftar kategori & sub kategori toko.
 */
export async function PUT(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    if (!Array.isArray(body?.kategori)) return apiBadRequest('Field kategori wajib berupa array.');
    const hasil = await simpanKategoriSub(body.kategori, tokoSesi(request));
    if (!hasil.ok) return apiBadRequest(hasil.error);
    return apiSuccess(hasil.kategori);
  } catch {
    return apiServerError('PUT /api/kategori-sub');
  }
}
