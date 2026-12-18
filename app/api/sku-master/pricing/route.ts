import { NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIE, verifyAuthToken } from '@/app/lib/authToken';
import { canAccessPath } from '@/app/lib/accessControl';
import { query } from '@/lib/db';
import { validPricing } from '@/app/lib/skuPricing';

export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
async function handle(req: NextRequest) {
  const user = verifyAuthToken(req.cookies.get(AUTH_COOKIE)?.value);
  if (!user?.tokoId || !canAccessPath(user.roles ?? [], '/data-master')) return json({ error: 'Akses Data Master diperlukan.' }, 403);
  const id = req.nextUrl.searchParams.get('id');
  if (!id || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) return json({ error: 'ID SKU tidak valid.' }, 400);
  try {
    if (req.method === 'GET') {
      const { rows } = await query('SELECT pricing_settings FROM sku_master WHERE id=$1 AND toko_id=$2', [id, user.tokoId]);
      return rows.length ? json({ settings: rows[0].pricing_settings }) : json({ error: 'SKU tidak ditemukan.' }, 404);
    }
    const host = req.headers.get('host');
    const origin = req.headers.get('origin');
    if (!host || (origin !== `https://${host}` && !(/^localhost(?::\d+)?$/.test(host) && origin === `http://${host}`))) return json({ error: 'Asal permintaan tidak valid.' }, 403);
    const input = await req.json().catch(() => null);
    if (!validPricing(input)) return json({ error: 'Setelan harga tidak valid.' }, 400);
    const { fee, fixed, target, discount } = input;
    const { rows } = await query(`UPDATE sku_master SET pricing_settings = $3::jsonb || jsonb_build_object('cost', harga_beli_baru, 'price', harga_jual, 'discounted', harga_diskon, 'discountPercent', diskon_persen, 'savedAt', NOW(), 'by', $4::text) WHERE id=$1 AND toko_id=$2 RETURNING pricing_settings`, [id, user.tokoId, JSON.stringify({ fee, fixed, target, discount }), user.name || user.sub]);
    return rows.length ? json({ settings: rows[0].pricing_settings }) : json({ error: 'SKU tidak ditemukan.' }, 404);
  } catch { return json({ error: 'Setelan harga tidak dapat diproses.' }, 503); }
}
export const GET = handle;
export const PUT = handle;
