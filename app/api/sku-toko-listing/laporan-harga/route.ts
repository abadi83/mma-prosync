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
 * GET /api/sku-toko-listing/laporan-harga?tokoMpId=...
 *
 * Laporan SKU yang harga tayangnya DI ATAS harga usulan — artinya bisa
 * diturunkan agar lebih kompetitif tanpa mengorbankan target margin.
 * Sekaligus menandai SKU yang marginnya di bawah target atau rugi.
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

    const { rows } = await query(
      `SELECT l.id, l.sku_id, l.sku_mp, l.nama_mp, l.toko_mp_id,
              l.harga_real, l.harga_manual, l.diskon_persen, l.diskon_nominal,
              l.toko_mp_id,
              sm.sku AS sku_master, sm.nama AS nama_master, sm.harga_beli_baru
         FROM sku_toko_listing l
         LEFT JOIN sku_master sm ON sm.id = l.sku_id
        WHERE l.toko_id = $1 AND l.tayang = TRUE${filter}`,
      params
    );

    const hasil: any[] = [];
    for (const r of rows) {
      const toko = petaToko.get(r.toko_mp_id);
      if (!toko) continue;
      const hpp = Number(r.harga_beli_baru || 0);
      if (hpp <= 0) continue; // tanpa HPP tidak bisa dihitung

      // Harga efektif (manual ?? real) dengan diskon bila ada
      const dasar = Number(r.harga_manual ?? r.harga_real ?? 0);
      const potPersen = Math.round(dasar * (Number(r.diskon_persen) || 0) / 100);
      const hargaEfektif = Math.max(0, dasar - potPersen - (Number(r.diskon_nominal) || 0));

      const hit = hitungListing({
        hargaReal: hargaEfektif,
        feePersen: (toko.persenFee || 0) + (toko.feeLain || 0),
        feeNominal: toko.feeNominal || 0,
        hpp,
        targetMargin: toko.targetMargin || 0,
        pajakPersen: toko.pajakPersen || 0,
        operasionalPersen: toko.operasionalPersen || 0,
      });

      // Hanya yang punya harga usulan
      if (hit.hargaUsulan === null) continue;

      // selisih > 0 artinya harga tayang LEBIH TINGGI dari harga usulan
      const selisih = hargaEfektif - hit.hargaUsulan;
      hasil.push({
        listingId: r.id,
        /** id SKU master — untuk tombol pintas "Edit Produk" (buka form Ubah SKU). */
        skuId: r.sku_id,
        sku: r.sku_master || r.sku_mp || '',
        nama: r.nama_master || r.nama_mp || '',
        marketplace: toko.marketplace,
        tokoNama: toko.nama,
        tokoMpId: r.toko_mp_id,
        hargaTayang: hargaEfektif,
        hargaUsulan: hit.hargaUsulan,
        selisih,
        /** Bisa turun sebesar ini (Rp) agar sampai harga usulan */
        bisaTurun: selisih > 0 ? selisih : 0,
        marginSekarang: hit.marginAktual,
        marginTarget: hit.targetMargin,
        labaSekarang: hit.laba,
        /** Status: 'atas' (bisa turun), 'pas', 'bawah' (di bawah target) */
        status: selisih > 0 ? 'atas' : (hit.marginAktual !== null && hit.targetMargin > 0 && hit.marginAktual < hit.targetMargin ? 'bawah' : 'pas'),
      });
    }

    // Urutkan: yang bisa turun paling besar di atas
    hasil.sort((a, b) => b.bisaTurun - a.bisaTurun);

    return json({
      total: hasil.length,
      bisaTurun: hasil.filter(h => h.status === 'atas').length,
      diBawahTarget: hasil.filter(h => h.status === 'bawah').length,
      items: hasil,
    });
  } catch (err: any) {
    console.error('GET /api/sku-toko-listing/laporan-harga error:', err?.message);
    return json({ error: 'Gagal membuat laporan harga' }, 500);
  }
}
