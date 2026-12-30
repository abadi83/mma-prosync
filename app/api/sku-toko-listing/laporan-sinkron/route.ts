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

/** Selisih dianggap wajar bila ≤ 2% dari harga usulan. */
const TOLERANSI = 0.02;

/**
 * GET /api/sku-toko-listing/laporan-sinkron
 *
 * Bandingkan Harga Jual di Master SKU (internal) dengan harga usulan MP
 * per toko. Menandai SKU yang tidak sinkron:
 *   - 'bawah' : harga jual internal < harga usulan → kalau dipakai di MP bisa kurang margin
 *   - 'atas'  : harga jual internal > harga usulan → bisa diturunkan agar kompetitif
 *   - 'sinkron': selisih dalam toleransi 2%
 */
export async function GET(request: Request) {
  try {
    const payload = getPayload(request);
    if (!payload) return json({ error: 'Sesi berakhir. Silakan login ulang.' }, 401);

    const tokoMpId = new URL(request.url).searchParams.get('tokoMpId') || undefined;
    const daftarToko = await getMarketplaceToko(payload.tokoId);
    const petaToko = new Map(daftarToko.map(t => [t.id, t]));

    const params: any[] = [payload.tokoId];
    let filter = '';
    if (tokoMpId) { params.push(tokoMpId); filter = ' AND l.toko_mp_id = $2'; }

    // Ambil SKU master + listing yang tayang
    const { rows } = await query(
      `SELECT l.id AS listing_id, l.toko_mp_id, l.harga_real, l.harga_manual,
              l.diskon_persen, l.diskon_nominal, l.toko_mp_id,
              sm.id AS sku_id, sm.sku, sm.nama, sm.harga_beli_baru, sm.harga_jual
         FROM sku_toko_listing l
         JOIN sku_master sm ON sm.id = l.sku_id
        WHERE l.toko_id = $1 AND l.tayang = TRUE${filter}`,
      params
    );

    const hasil: any[] = [];
    for (const r of rows) {
      const toko = petaToko.get(r.toko_mp_id);
      if (!toko) continue;
      const hpp = Number(r.harga_beli_baru || 0);
      const hargaJual = Number(r.harga_jual || 0);
      if (hpp <= 0 || hargaJual <= 0) continue; // butuh HPP & harga jual

      // Harga efektif MP (manual ?? real, setelah diskon)
      const dasar = Number(r.harga_manual ?? r.harga_real ?? 0);
      const potPersen = Math.round(dasar * (Number(r.diskon_persen) || 0) / 100);
      const hargaMp = Math.max(0, dasar - potPersen - (Number(r.diskon_nominal) || 0));

      // Harga usulan berdasarkan setelan toko
      const hit = hitungListing({
        hargaReal: hargaMp,
        feePersen: (toko.persenFee || 0) + (toko.feeLain || 0),
        feeNominal: toko.feeNominal || 0,
        hpp,
        targetMargin: toko.targetMargin || 0,
        pajakPersen: toko.pajakPersen || 0,
        operasionalPersen: toko.operasionalPersen || 0,
      });
      if (hit.hargaUsulan === null) continue;

      const selisih = hargaJual - hit.hargaUsulan;         // + = harga jual lebih tinggi
      const selisihPersen = hit.hargaUsulan > 0 ? (selisih / hit.hargaUsulan) * 100 : 0;
      const batas = hit.hargaUsulan * TOLERANSI;

      let status: 'sinkron' | 'atas' | 'bawah';
      if (Math.abs(selisih) <= batas) status = 'sinkron';
      else if (selisih > 0) status = 'atas';
      else status = 'bawah';

      hasil.push({
        skuId: r.sku_id,
        sku: r.sku,
        nama: r.nama || '',
        marketplace: toko.marketplace,
        tokoNama: toko.nama,
        tokoMpId: r.toko_mp_id,
        hpp,
        hargaJual,
        hargaMp,
        hargaUsulan: hit.hargaUsulan,
        selisih,
        selisihPersen,
        status,
        /** Selisih harga jual terhadap harga MP (bukan usulan) */
        selisihJualVsMp: hargaJual - hargaMp,
      });
    }

    // Urutkan: yang selisih persennya paling besar dulu
    hasil.sort((a, b) => Math.abs(b.selisihPersen) - Math.abs(a.selisihPersen));

    return json({
      total: hasil.length,
      sinkron: hasil.filter(h => h.status === 'sinkron').length,
      atas: hasil.filter(h => h.status === 'atas').length,
      bawah: hasil.filter(h => h.status === 'bawah').length,
      items: hasil,
    });
  } catch (err: any) {
    console.error('GET /api/sku-toko-listing/laporan-sinkron error:', err?.message);
    return json({ error: 'Gagal membuat laporan sinkron harga' }, 500);
  }
}
