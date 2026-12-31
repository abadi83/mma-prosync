import { NextRequest } from 'next/server';
import { updateStokSku } from '@/app/services/skuMasterService';
import { apiSuccess, apiBadRequest, apiNotFound, apiServerError } from '@/app/lib/apiResponse';
import { AUTH_COOKIE, verifyAuthToken } from '@/app/lib/authToken';

export const dynamic = 'force-dynamic';

function tokoSesi(request: Request): string | undefined {
  const cookieHeader = request.headers.get('cookie') || '';
  const token = cookieHeader.match(new RegExp(`(?:^|;\\s*)${AUTH_COOKIE}=([^;]*)`))?.[1];
  return verifyAuthToken(token)?.tokoId || undefined;
}

/**
 * PUT /api/sku-master/stok
 * Body: { sku | id, stok }  (mutlak)  atau  { sku | id, delta: number } (relatif)
 * juga menerima daftar: { items: [{ sku, stok | delta }], keterangan? }
 *
 * Kenapa endpoint terpisah? PUT /api/sku-master menerima SELURUH objek SKU dan
 * dipakai form master. Update stok harian (barang masuk/keluar, picking, koreksi
 * PO) cukup memakai endpoint ringan ini: hanya kolom stok yang ditulis, dan
 * `delta` dihitung server-side (atomik) sehingga tidak ada lost update saat
 * beberapa perangkat mengubah stok bersamaan.
 */
export async function PUT(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const items: any[] = Array.isArray(body?.items) ? body.items : [body];
    if (items.length === 0) return apiBadRequest('Tidak ada data stok untuk diupdate.');

    const tokoId = body?.toko_id ?? tokoSesi(request);
    const hasil: any[] = [];
    const gagal: string[] = [];

    for (const raw of items) {
      const key = String(raw?.sku || raw?.id || '').trim();
      if (!key) { gagal.push('(tanpa sku)'); continue; }
      const hasAbsolut = raw?.stok !== undefined && raw?.stok !== null && raw?.stok !== '';
      const delta = Number(raw?.delta);
      if (!hasAbsolut && !Number.isFinite(delta)) { gagal.push(key); continue; }

      const updated = await updateStokSku(
        key,
        hasAbsolut ? { stok: Math.max(0, Math.trunc(Number(raw.stok) || 0)) } : { delta: Math.trunc(delta) },
        tokoId,
      );
      if (!updated) { gagal.push(key); continue; }
      hasil.push({ sku: updated.sku, stok: updated.stok });
    }

    if (hasil.length === 0) return apiNotFound('SKU tidak ditemukan.');
    return apiSuccess({ success: true, updated: hasil, gagal });
  } catch (err: any) {
    console.error('PUT /api/sku-master/stok error:', err?.message);
    return apiServerError('PUT /api/sku-master/stok');
  }
}
