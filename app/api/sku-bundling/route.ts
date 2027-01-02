import { NextResponse } from 'next/server';
import { AUTH_COOKIE, verifyAuthToken } from '@/app/lib/authToken';
import {
  createBundling, getDaftarBundling, rekomendasiBundling, tandaiTayangBundling, autoTayangBundling,
} from '@/app/services/skuBundlingService';

export const dynamic = 'force-dynamic';
const json = (data: any, status = 200) => NextResponse.json(data, { status });

function getPayload(request: Request) {
  const cookieHeader = request.headers.get('cookie') || '';
  const token = cookieHeader.match(new RegExp(`(?:^|;\\s*)${AUTH_COOKIE}=([^;]*)`))?.[1];
  return verifyAuthToken(token);
}

/**
 * GET /api/sku-bundling
 *   (tanpa param)                 -> daftar SKU bundling
 *   ?rekomendasi=<hpp>&lama=<rp>  -> rekomendasi harga per toko
 */
export async function GET(request: Request) {
  try {
    const payload = getPayload(request);
    if (!payload) return json({ error: 'Sesi berakhir. Silakan login ulang.' }, 401);

    const { searchParams } = new URL(request.url);
    const rekomendasi = searchParams.get('rekomendasi');

    if (rekomendasi !== null) {
      const hpp = Number(rekomendasi) || 0;
      const lama = Number(searchParams.get('lama')) || 0;
      return json(await rekomendasiBundling(hpp, lama, payload.tokoId));
    }

    return json(await getDaftarBundling(payload.tokoId));
  } catch (err: any) {
    console.error('GET /api/sku-bundling error:', err?.message);
    return json({ error: 'Gagal memuat SKU Bundling' }, 500);
  }
}

/**
 * POST /api/sku-bundling — buat SKU Bundling baru.
 * Body: { nama, komponen:[{komponenSkuId, qty}], kategori?, satuan?, hargaJualBaru? }
 */
export async function POST(request: Request) {
  try {
    const payload = getPayload(request);
    if (!payload) return json({ error: 'Sesi berakhir. Silakan login ulang.' }, 401);

    const body = await request.json();
    const hasil = await createBundling(
      {
        nama: String(body?.nama || '').trim(),
        komponen: Array.isArray(body?.komponen) ? body.komponen : [],
        kategori: body?.kategori,
        satuan: body?.satuan,
        hargaJualBaru: Number(body?.hargaJualBaru) || 0,
      },
      payload.tokoId
    );

    // Rekomendasi per toko dari HPP terbaru untuk ditampilkan di layar sukses.
    const rekomendasi = await rekomendasiBundling(hasil.totalHpp, 0, payload.tokoId);

    // Auto-tayang ke semua toko MP dengan harga rekomendasi (default aktif).
    let ditayangkan = 0;
    if (body?.autoTayang !== false) {
      ditayangkan = await autoTayangBundling(hasil.id, {
        totalHpp: hasil.totalHpp,
        hargaJualBaru: Number(body?.hargaJualBaru) || 0,
      }, payload.tokoId);
    }

    return json({ success: true, ...hasil, rekomendasi, ditayangkan });
  } catch (err: any) {
    if (err?.code === 'SKU_DUPLIKAT') return json({ error: err.message }, 409);
    if (String(err?.code || '').startsWith('BUNDLING_')) return json({ error: err.message }, 400);
    console.error('POST /api/sku-bundling error:', err?.message);
    return json({ error: err?.message || 'Gagal membuat SKU Bundling' }, 500);
  }
}

/**
 * PUT /api/sku-bundling — tandai tayang di toko (setelah upload ke MP).
 * Body: { skuId, tokoMpId, harga, diskonPersen?, diskonNominal? }
 */
export async function PUT(request: Request) {
  try {
    const payload = getPayload(request);
    if (!payload) return json({ error: 'Sesi berakhir. Silakan login ulang.' }, 401);

    const body = await request.json();
    const skuId = String(body?.skuId || '').trim();
    const tokoMpId = String(body?.tokoMpId || '').trim();
    const harga = Number(body?.harga) || 0;
    if (!skuId || !tokoMpId || harga <= 0) return json({ error: 'skuId, tokoMpId, dan harga wajib diisi.' }, 400);

    const r = await tandaiTayangBundling(skuId, {
      tokoMpId, harga,
      diskonPersen: Number(body?.diskonPersen) || 0,
      diskonNominal: Number(body?.diskonNominal) || 0,
    }, payload.tokoId);
    if (!r.ok) return json({ error: 'Gagal menandai tayang.' }, 400);
    return json({ success: true });
  } catch (err: any) {
    console.error('PUT /api/sku-bundling error:', err?.message);
    return json({ error: 'Gagal menandai tayang' }, 500);
  }
}
