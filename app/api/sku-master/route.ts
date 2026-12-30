import { NextResponse } from 'next/server';
import { getAllSku, createSku, updateSku, deleteSku, bulkUpsertSku, SkuItem } from '@/app/services/skuMasterService';
import { AUTH_COOKIE, verifyAuthToken } from '@/app/lib/authToken';

export const dynamic = 'force-dynamic';

function apiJson(data: any, status = 200) {
  return NextResponse.json(data, { status });
}

/** Toko milik sesi login (undefined = pakai DEFAULT_TOKO seperti sebelumnya). */
function tokoSesi(request: Request): string | undefined {
  const cookieHeader = request.headers.get('cookie') || '';
  const token = cookieHeader.match(new RegExp(`(?:^|;\\s*)${AUTH_COOKIE}=([^;]*)`))?.[1];
  const payload = verifyAuthToken(token);
  return payload?.tokoId || undefined;
}

export async function GET() {
  try {
    const items = await getAllSku();
    return apiJson(items);
  } catch (err: any) {
    console.error('GET /api/sku-master error:', err?.message);
    return apiJson({ error: 'Gagal mengambil data SKU' }, 500);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    if (Array.isArray(body)) {
      const items = await bulkUpsertSku(body as Omit<SkuItem, 'id'>[]);
      return apiJson({ success: true, count: items.length, items });
    }
    const { sku, nama, buatBaru } = body;
    if (!sku || !nama) return apiJson({ error: 'sku dan nama wajib diisi' }, 400);
    // buatBaru = true dipakai form SKU Produksi: membuat SKU BARU tidak boleh
    // menimpa SKU yang sudah ada (harga jual & stok lama bisa ikut terhapus).
    const item = await createSku(body, tokoSesi(request), buatBaru === true);
    return apiJson({ success: true, item });
  } catch (err: any) {
    if (err?.code === 'SKU_DUPLIKAT') return apiJson({ error: err.message }, 409);
    console.error('POST /api/sku-master error:', err?.message);
    return apiJson({ error: 'Gagal menyimpan SKU' }, 500);
  }
}

export async function PUT(request: Request) {
  try {
    const body = await request.json();
    const { id, ...rest } = body;
    if (!id) return apiJson({ error: 'id wajib diisi' }, 400);
    const item = await updateSku(id, rest);
    if (!item) return apiJson({ error: 'SKU tidak ditemukan' }, 404);
    return apiJson({ success: true, item });
  } catch (err: any) {
    console.error('PUT /api/sku-master error:', err?.message);
    return apiJson({ error: 'Gagal mengupdate SKU' }, 500);
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) return apiJson({ error: 'id wajib diisi' }, 400);
    const ok = await deleteSku(id, tokoSesi(request));
    if (!ok) return apiJson({ error: 'SKU tidak ditemukan' }, 404);
    return apiJson({ success: true, deleted: true });
  } catch (err: any) {
    // SKU masih dipakai sebagai bahan SKU produksi lain (FK RESTRICT).
    if (err?.code === 'SKU_DIPAKAI_BAHAN') return apiJson({ error: err.message }, 409);
    console.error('DELETE /api/sku-master error:', err?.message);
    return apiJson({ error: 'Gagal menghapus SKU' }, 500);
  }
}
