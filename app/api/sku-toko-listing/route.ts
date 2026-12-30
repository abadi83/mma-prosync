import { NextResponse } from 'next/server';
import { AUTH_COOKIE, verifyAuthToken } from '@/app/lib/authToken';
import { getListingBySku, getListingByToko, getListingRingkas, upsertListing, editHargaListing, deleteListing } from '@/app/services/skuTokoListingService';

export const dynamic = 'force-dynamic';
const json = (data: any, status = 200) => NextResponse.json(data, { status });

function getPayload(request: Request) {
  const cookieHeader = request.headers.get('cookie') || '';
  const token = cookieHeader.match(new RegExp(`(?:^|;\\s*)${AUTH_COOKIE}=([^;]*)`))?.[1];
  return verifyAuthToken(token);
}

/**
 * GET /api/sku-toko-listing
 *   ?skuId=<uuid>     -> daftar toko tempat SKU ini tayang (panel Master SKU)
 *   ?tokoMpId=<uuid>  -> daftar SKU yang tayang di satu toko marketplace
 */
export async function GET(request: Request) {
  try {
    const payload = getPayload(request);
    if (!payload) return json({ error: 'Sesi berakhir. Silakan login ulang.' }, 401);

    const { searchParams } = new URL(request.url);
    const skuId = searchParams.get('skuId');
    const tokoMpId = searchParams.get('tokoMpId');

    // Ringkasan seluruh listing untuk tabel Master SKU (satu request).
    if (searchParams.get('byToko') === '1') {
      return json(await getListingRingkas(payload.tokoId));
    }
    if (skuId) return json(await getListingBySku(skuId, payload.tokoId));
    if (tokoMpId) return json(await getListingByToko(tokoMpId, payload.tokoId));
    return json({ error: 'skuId atau tokoMpId wajib diisi.' }, 400);
  } catch (err: any) {
    console.error('GET /api/sku-toko-listing error:', err?.message);
    return json({ error: 'Gagal memuat data tayang marketplace' }, 500);
  }
}

/**
 * POST /api/sku-toko-listing — upsert satu listing (idempoten per skuId+tokoMpId).
 * Dipakai panel Master SKU dan (nanti) proses upload produk per marketplace per toko.
 */
export async function POST(request: Request) {
  try {
    const payload = getPayload(request);
    if (!payload) return json({ error: 'Sesi berakhir. Silakan login ulang.' }, 401);

    const body = await request.json();
    const skuId = String(body?.skuId || '').trim();
    const tokoMpId = String(body?.tokoMpId || '').trim();
    const hargaReal = Number(body?.hargaReal);

    if (!skuId || !tokoMpId) return json({ error: 'skuId dan tokoMpId wajib diisi.' }, 400);
    if (!Number.isFinite(hargaReal) || hargaReal < 0) return json({ error: 'Harga real tidak valid.' }, 400);

    const item = await upsertListing(
      {
        skuId,
        tokoMpId,
        skuMp: body?.skuMp,
        namaMp: body?.namaMp,
        urlProduk: body?.urlProduk,
        hargaReal,
        diskon: Number(body?.diskon) || 0,
        feePersen: Number(body?.feePersen) || 0,
        feeNominal: Number(body?.feeNominal) || 0,
        feeLain: Number(body?.feeLain) || 0,
        hpp: Number(body?.hpp) || 0,
        targetMargin: Number(body?.targetMargin) || 0,
        pajakPersen: Number(body?.pajakPersen) || 0,
        operasionalPersen: Number(body?.operasionalPersen) || 0,
        tayang: body?.tayang !== false,
        sumber: body?.sumber,
      },
      payload.tokoId
    );
    return json({ success: true, item });
  } catch (err: any) {
    console.error('POST /api/sku-toko-listing error:', err?.message);
    return json({ error: 'Gagal menyimpan data tayang marketplace' }, 500);
  }
}

/**
 * PUT /api/sku-toko-listing — ubah harga & diskon satu listing.
 * Body: { id, hargaManual?, diskonPersen?, diskonNominal? }
 */
export async function PUT(request: Request) {
  try {
    const payload = getPayload(request);
    if (!payload) return json({ error: 'Sesi berakhir. Silakan login ulang.' }, 401);

    const body = await request.json();
    const id = String(body?.id || '').trim();
    if (!id) return json({ error: 'id wajib diisi.' }, 400);

    const item = await editHargaListing(
      id,
      {
        hargaManual: body?.hargaManual === undefined || body?.hargaManual === null || body?.hargaManual === ''
          ? null
          : Number(body.hargaManual),
        diskonPersen: body?.diskonPersen === undefined ? undefined : Number(body.diskonPersen),
        diskonNominal: body?.diskonNominal === undefined ? undefined : Number(body.diskonNominal),
        targetMarginOverride: body?.targetMarginOverride === undefined
          ? undefined
          : (body.targetMarginOverride === null || body.targetMarginOverride === ''
            ? null
            : Number(body.targetMarginOverride)),
      },
      payload.tokoId
    );
    if (!item) return json({ error: 'Data tidak ditemukan atau nilai tidak valid.' }, 404);
    return json({ success: true, item });
  } catch (err: any) {
    console.error('PUT /api/sku-toko-listing error:', err?.message);
    return json({ error: 'Gagal mengubah harga' }, 500);
  }
}

/** DELETE /api/sku-toko-listing?id=<uuid> */
export async function DELETE(request: Request) {
  try {
    const payload = getPayload(request);
    if (!payload) return json({ error: 'Sesi berakhir. Silakan login ulang.' }, 401);

    const id = new URL(request.url).searchParams.get('id');
    if (!id) return json({ error: 'id wajib diisi.' }, 400);

    const ok = await deleteListing(id, payload.tokoId);
    if (!ok) return json({ error: 'Data tidak ditemukan.' }, 404);
    return json({ success: true, deleted: true });
  } catch (err: any) {
    console.error('DELETE /api/sku-toko-listing error:', err?.message);
    return json({ error: 'Gagal menghapus data tayang marketplace' }, 500);
  }
}
