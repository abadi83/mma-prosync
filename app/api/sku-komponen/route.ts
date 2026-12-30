import { NextResponse } from 'next/server';
import { AUTH_COOKIE, verifyAuthToken } from '@/app/lib/authToken';
import {
  getKomponenBySku, segarkanHargaMaster, gantiKomponen,
  rekomendasiSemuaToko, getDaftarSkuProduksi, terapkanHppProduksi, terapkanHargaJual,
} from '@/app/services/skuKomponenService';

export const dynamic = 'force-dynamic';
const json = (data: any, status = 200) => NextResponse.json(data, { status });

function getPayload(request: Request) {
  const cookieHeader = request.headers.get('cookie') || '';
  const token = cookieHeader.match(new RegExp(`(?:^|;\\s*)${AUTH_COOKIE}=([^;]*)`))?.[1];
  return verifyAuthToken(token);
}

/**
 * GET /api/sku-komponen
 *   (tanpa param)           -> daftar semua SKU produksi
 *   ?skuOlahanId=<uuid>     -> komponen satu SKU produksi (+ segarkan harga master)
 *   ?rekomendasi=<uuid>     -> rekomendasi harga jual per toko
 */
export async function GET(request: Request) {
  try {
    const payload = getPayload(request);
    if (!payload) return json({ error: 'Sesi berakhir. Silakan login ulang.' }, 401);

    const { searchParams } = new URL(request.url);
    const skuOlahanId = searchParams.get('skuOlahanId');
    const rekomendasiId = searchParams.get('rekomendasi');

    if (rekomendasiId) {
      const list = await getKomponenBySku(rekomendasiId, payload.tokoId);
      const total = list.reduce((s, k) => s + k.subtotal, 0);
      return json({ totalHpp: total, toko: await rekomendasiSemuaToko(total, payload.tokoId) });
    }

    if (skuOlahanId) {
      await segarkanHargaMaster(skuOlahanId, payload.tokoId);
      const komponen = await getKomponenBySku(skuOlahanId, payload.tokoId);
      const totalHpp = komponen.reduce((s, k) => s + k.subtotal, 0);
      return json({ komponen, totalHpp });
    }

    return json(await getDaftarSkuProduksi(payload.tokoId));
  } catch (err: any) {
    console.error('GET /api/sku-komponen error:', err?.message);
    return json({ error: 'Gagal memuat komponen produksi' }, 500);
  }
}

/**
 * POST /api/sku-komponen — simpan komponen satu SKU produksi.
 * Body: { skuOlahanId, komponen: [...], terapkanHpp?: boolean, hargaJual?: number }
 */
export async function POST(request: Request) {
  try {
    const payload = getPayload(request);
    if (!payload) return json({ error: 'Sesi berakhir. Silakan login ulang.' }, 401);

    const body = await request.json();
    const skuOlahanId = String(body?.skuOlahanId || '').trim();
    if (!skuOlahanId) return json({ error: 'skuOlahanId wajib diisi.' }, 400);
    if (!Array.isArray(body?.komponen)) return json({ error: 'Daftar komponen wajib berupa array.' }, 400);

    // 1. Simpan komponen & hitung HPP
    const hasil = await gantiKomponen(skuOlahanId, body.komponen, payload.tokoId);

    // 2. Opsional: terapkan HPP produksi ke harga beli
    if (body?.terapkanHpp === true && hasil.totalHpp > 0) {
      await terapkanHppProduksi(skuOlahanId, payload.tokoId);
    }

    // 3. Opsional: terapkan harga jual hasil rekomendasi
    if (Number(body?.hargaJual) > 0) {
      await terapkanHargaJual(skuOlahanId, Number(body.hargaJual), payload.tokoId);
    }

    // 4. Rekomendasi per toko dari HPP terbaru
    const rekomendasi = await rekomendasiSemuaToko(hasil.totalHpp, payload.tokoId);

    return json({ success: true, ...hasil, rekomendasi });
  } catch (err: any) {
    console.error('POST /api/sku-komponen error:', err?.message);
    return json({ error: err?.message || 'Gagal menyimpan komponen produksi' }, 500);
  }
}
