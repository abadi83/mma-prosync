import { NextResponse } from 'next/server';
import { AUTH_COOKIE, verifyAuthToken } from '@/app/lib/authToken';
import {
  getKomponenVarian, segarkanHargaKomponenVarian, gantiKomponenVarian,
  rekomendasiVarian, getDaftarVarian, simpanHasilVarian, getSkuShareExisting, autoTayangVarian,
} from '@/app/services/skuVarianService';

export const dynamic = 'force-dynamic';
const json = (data: any, status = 200) => NextResponse.json(data, { status });

function getPayload(request: Request) {
  const cookieHeader = request.headers.get('cookie') || '';
  const token = cookieHeader.match(new RegExp(`(?:^|;\\s*)${AUTH_COOKIE}=([^;]*)`))?.[1];
  return verifyAuthToken(token);
}

/**
 * GET /api/sku-varian
 *   (tanpa param)              -> daftar semua SKU Varian
 *   ?existing=1                -> daftar SKU existing yang bisa jadi SKU Varian (share/'+')
 *   ?skuVarianId=<uuid>        -> komponen satu SKU Varian (+ segarkan harga komponen)
 *   ?skuVarianId=<uuid>&rekomendasi=1 -> rekomendasi harga per toko + perbandingan lama vs baru
 */
export async function GET(request: Request) {
  try {
    const payload = getPayload(request);
    if (!payload) return json({ error: 'Sesi berakhir. Silakan login ulang.' }, 401);

    const { searchParams } = new URL(request.url);
    const skuVarianId = searchParams.get('skuVarianId');
    const existing = searchParams.get('existing');
    const rekomendasi = searchParams.get('rekomendasi');

    // Daftar SKU existing yang layak dijadikan SKU Varian.
    if (existing === '1') {
      return json(await getSkuShareExisting(payload.tokoId));
    }

    // Rekomendasi harga per toko + perbandingan.
    // `hpp` (opsional): HPP dari editor yang sedang terbuka — bila ada, dipakai
    // untuk hitung live tanpa menunggu tersimpan.
    if (rekomendasi === '1') {
      if (!skuVarianId) return json({ error: 'skuVarianId wajib diisi.' }, 400);
      const hppParam = Number(searchParams.get('hpp')) || 0;
      return json(await rekomendasiVarian(hppParam, skuVarianId, payload.tokoId));
    }

    // Komponen satu SKU Varian + HPP.
    if (skuVarianId) {
      await segarkanHargaKomponenVarian(skuVarianId, payload.tokoId);
      const komponen = await getKomponenVarian(skuVarianId, payload.tokoId);
      const totalHpp = komponen.reduce((s, k) => s + k.subtotal, 0);
      return json({ komponen, totalHpp });
    }

    return json(await getDaftarVarian(payload.tokoId));
  } catch (err: any) {
    console.error('GET /api/sku-varian error:', err?.message);
    return json({ error: 'Gagal memuat data SKU Varian' }, 500);
  }
}

/**
 * POST /api/sku-varian — simpan komponen SKU Varian + snapshot HPP.
 * Body: { skuVarianId, komponen: [...], hargaJualBaru?, terapkanHargaJual? }
 */
export async function POST(request: Request) {
  try {
    const payload = getPayload(request);
    if (!payload) return json({ error: 'Sesi berakhir. Silakan login ulang.' }, 401);

    const body = await request.json();
    const skuVarianId = String(body?.skuVarianId || '').trim();
    if (!skuVarianId) return json({ error: 'skuVarianId wajib diisi.' }, 400);
    if (!Array.isArray(body?.komponen)) return json({ error: 'Daftar komponen wajib berupa array.' }, 400);

    // 1. Simpan komponen & hitung HPP varian (sekaligus set sku_varian = TRUE).
    const hasil = await gantiKomponenVarian(skuVarianId, body.komponen, payload.tokoId);

    // 2. Simpan hasil (badge + snapshot harga lama → baru + HPP sebagai Harga Modal).
    const simpan = await simpanHasilVarian(
      skuVarianId,
      {
        hargaJualBaru: Number(body?.hargaJualBaru) > 0 ? Number(body.hargaJualBaru) : undefined,
        terapkanHargaJual: body?.terapkanHargaJual === true,
        hppVarian: hasil.totalHpp,
        // Default: terapkan HPP ke Harga Modal kecuali dikirim false.
        terapkanHpp: body?.terapkanHpp !== false,
      },
      payload.tokoId
    );

    // 3. Rekomendasi per toko dari HPP terbaru.
    const rekomendasi = await rekomendasiVarian(hasil.totalHpp, skuVarianId, payload.tokoId);

    // 4. Auto-tayang ke semua toko MP dengan harga rekomendasi (default aktif).
    let ditayangkan = 0;
    if (body?.autoTayang !== false) {
      ditayangkan = await autoTayangVarian(skuVarianId, {
        totalHpp: hasil.totalHpp,
        hargaJualBaru: Number(body?.hargaJualBaru) || 0,
      }, payload.tokoId);
    }

    return json({ success: true, ...hasil, simpan, rekomendasi, ditayangkan });
  } catch (err: any) {
    console.error('POST /api/sku-varian error:', err?.message);
    return json({ error: err?.message || 'Gagal menyimpan SKU Varian' }, 500);
  }
}
