import { NextResponse } from 'next/server';
import { AUTH_COOKIE, verifyAuthToken } from '@/app/lib/authToken';
import { query } from '@/lib/db';
import { getMarketplaceToko } from '@/app/services/marketplaceTokoService';
import { hitungListing } from '@/app/lib/skuTokoListing';

export const dynamic = 'force-dynamic';
const json = (data: any, status = 200) => NextResponse.json(data, { status });

function getPayload(request: Request) {
  const cookieHeader = request.headers.get('cookie') || '';
  const token = cookieHeader.match(new RegExp(`(?:^|;\\s*)${AUTH_COOKIE}=([^;]*)`))?.[1];
  return verifyAuthToken(token);
}

/**
 * GET /api/sku-toko-listing/rekomendasi?skuId=...
 *
 * Untuk satu SKU, hitung harga yang disarankan di SETIAP toko marketplace
 * berdasarkan setelan toko (fee, biaya tetap, pajak, operasional, target margin)
 * dan HPP SKU tersebut. Sekaligus menandai toko yang sudah punya listing.
 */
export async function GET(request: Request) {
  try {
    const payload = getPayload(request);
    if (!payload) return json({ error: 'Sesi berakhir. Silakan login ulang.' }, 401);

    const skuId = new URL(request.url).searchParams.get('skuId');
    if (!skuId) return json({ error: 'skuId wajib diisi.' }, 400);

    // Ambil SKU + HPP
    const { rows: skuRows } = await query(
      'SELECT id, sku, nama, harga_beli_baru, harga_jual FROM sku_master WHERE id = $1 AND toko_id = $2',
      [skuId, payload.tokoId]
    );
    if (!skuRows[0]) return json({ error: 'SKU tidak ditemukan.' }, 404);
    const sku = skuRows[0];
    const hpp = Number(sku.harga_beli_baru || 0);

    // Setelan semua toko
    const daftarToko = await getMarketplaceToko(payload.tokoId);

    // Listing yang sudah ada untuk SKU ini
    const { rows: sudah } = await query(
      'SELECT toko_mp_id, harga_real, tayang FROM sku_toko_listing WHERE sku_id = $1 AND toko_id = $2',
      [skuId, payload.tokoId]
    );
    const petaSudah = new Map(sudah.map(r => [r.toko_mp_id, r]));

    const hasil = daftarToko.map(t => {
      const ada = petaSudah.get(t.id);
      const hit = hitungListing({
        hargaReal: 0, // harga belum ditentukan
        feePersen: (t.persenFee || 0) + (t.feeLain || 0),
        feeNominal: t.feeNominal || 0,
        hpp,
        targetMargin: t.targetMargin || 0,
        pajakPersen: t.pajakPersen || 0,
        operasionalPersen: t.operasionalPersen || 0,
      });
      return {
        tokoMpId: t.id,
        marketplace: t.marketplace,
        tokoNama: t.nama,
        feePersen: (t.persenFee || 0) + (t.feeLain || 0),
        feeNominal: t.feeNominal || 0,
        pajakPersen: t.pajakPersen || 0,
        operasionalPersen: t.operasionalPersen || 0,
        targetMargin: t.targetMargin || 0,
        /** Harga usulan agar target margin tercapai di toko ini. */
        hargaUsulan: hit.hargaUsulan,
        /** Laba yang akan didapat bila memakai harga usulan. */
        labaUsulan: hit.hargaUsulan !== null
          ? hitungListing({
              hargaReal: hit.hargaUsulan,
              feePersen: (t.persenFee || 0) + (t.feeLain || 0),
              feeNominal: t.feeNominal || 0,
              hpp,
              targetMargin: t.targetMargin || 0,
              pajakPersen: t.pajakPersen || 0,
              operasionalPersen: t.operasionalPersen || 0,
            }).laba
          : null,
        /** Sudah punya listing di toko ini? */
        sudahAda: Boolean(ada),
        tayangSekarang: ada ? ada.tayang !== false : false,
        hargaSekarang: ada && ada.harga_real !== null ? Number(ada.harga_real) : null,
      };
    });

    return json({
      sku: { id: sku.id, sku: sku.sku, nama: sku.nama, hpp, hargaJual: Number(sku.harga_jual || 0) },
      toko: hasil,
    });
  } catch (err: any) {
    console.error('GET /api/sku-toko-listing/rekomendasi error:', err?.message);
    return json({ error: 'Gagal menghitung rekomendasi harga' }, 500);
  }
}
