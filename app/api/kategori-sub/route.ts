import {
  getKategoriSub,
  simpanKategoriSub,
  getKategoriMentah,
  daftarkanKategori,
  tambahSubKategori,
  hapusKategori,
  hapusSubKategori,
} from '@/app/services/kategoriSubService';
import { apiSuccess, apiCreated, apiBadRequest, apiNotFound, apiServerError } from '@/app/lib/apiResponse';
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
 *   (tanpa param)      -> daftar kategori resmi + sub kategori (dropdown Master SKU)
 *   ?mentah=1          -> daftar kategori "mentah" dari sku_master yang belum terdaftar
 */
export async function GET(request: Request) {
  try {
    if (new URL(request.url).searchParams.get('mentah') === '1') {
      return apiSuccess(await getKategoriMentah(tokoSesi(request)));
    }
    return apiSuccess(await getKategoriSub(tokoSesi(request)));
  } catch {
    return apiServerError('GET /api/kategori-sub');
  }
}

/**
 * POST /api/kategori-sub
 *   { nama }                      -> daftarkan kategori baru (dipakai juga untuk kategori mentah)
 *   { kategoriId, nama }          -> tambah sub kategori ke kategori tertentu
 */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const nama = String(body?.nama || '').trim();
    if (!nama) return apiBadRequest('Nama wajib diisi.');

    if (body?.kategoriId) {
      const sub = await tambahSubKategori(String(body.kategoriId), nama, tokoSesi(request));
      if (!sub) return apiNotFound('Kategori tidak ditemukan.');
      return apiCreated(sub);
    }

    const kategori = await daftarkanKategori(nama, tokoSesi(request));
    if (!kategori) return apiBadRequest('Gagal menyimpan kategori.');
    return apiCreated(kategori);
  } catch {
    return apiServerError('POST /api/kategori-sub');
  }
}

/**
 * DELETE /api/kategori-sub?id=<uuid>[&jenis=sub]
 *   (tanpa jenis) -> hapus kategori beserta sub kategorinya
 *   jenis=sub     -> hapus satu sub kategori
 */
export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) return apiBadRequest('Parameter id wajib diisi.');

    const ok = searchParams.get('jenis') === 'sub'
      ? await hapusSubKategori(id, tokoSesi(request))
      : await hapusKategori(id, tokoSesi(request));

    if (!ok) return apiNotFound('Data tidak ditemukan.');
    return apiSuccess({ deleted: true });
  } catch {
    return apiServerError('DELETE /api/kategori-sub');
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
