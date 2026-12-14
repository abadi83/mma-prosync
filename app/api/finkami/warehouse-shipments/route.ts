import { NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIE, verifyAuthToken } from '@/app/lib/authToken';
import { getMarketplaceToko } from '@/app/services/marketplaceTokoService';
import { saveShipments } from '@/lib/finKamiShipmentStorage';
import { validStoreId } from '@/lib/finKamiStores';

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST(req: NextRequest) {
  const user = verifyAuthToken(req.cookies.get(AUTH_COOKIE)?.value);
  if (!user?.sub || !user.tokoId || (user.role !== 'admin' && !user.roles?.includes('admin'))) return json({ error: 'Khusus admin ERP.' }, 403);
  const host = req.headers.get('host');
  const origin = req.headers.get('origin');
  if (!host || (origin !== `https://${host}` && !(/^localhost(?::\d+)?$/.test(host) && origin === `http://${host}`))) return json({ error: 'Asal permintaan tidak valid.' }, 403);
  const text = await req.text();
  if (text.length > 1_000_000) return json({ error: 'File pelengkap terlalu besar.' }, 413);
  const body = await Promise.resolve().then(() => JSON.parse(text)).catch(() => null);
  if (!validStoreId(body?.storeId) || !Array.isArray(body.rows) || body.rows.length < 1 || body.rows.length > 5000) return json({ error: 'Pilih Master Toko dan unggah 1–5000 baris.' }, 400);
  const field = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= 160;
  try {
    const store = (await getMarketplaceToko()).find(s => s.id === body.storeId);
    if (!store) return json({ error: 'Master Toko tidak ditemukan.' }, 422);
    const rows = [];
    for (const r of body.rows) {
      if (!field(r?.orderId) || !field(r?.tracking) || !field(r?.courier)) return json({ error: 'Nomor pesanan, resi, atau kurir tidak valid.' }, 400);
      rows.push({ storeId: store.id, marketplace: store.marketplace, orderId: r.orderId.trim(), tracking: r.tracking.trim(), courier: r.courier.trim() });
    }
    await saveShipments(user, store.id, rows);
    return json({ count: rows.length });
  } catch { return json({ error: 'Pelengkap tidak bisa disimpan di server.' }, 503); }
}
