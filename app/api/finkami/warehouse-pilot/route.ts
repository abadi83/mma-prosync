import { NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIE, verifyAuthToken } from '@/app/lib/authToken';
import { resolveStoreMapping, marketplaceKey } from '@/app/lib/finKamiStores';
import { pilot } from '@/app/lib/finKamiPreview';
import { getMarketplaceToko } from '@/app/services/marketplaceTokoService';
import { readWarehouseSync } from '@/lib/finKamiWarehouseSync';
import { getStoreMapping } from '@/lib/finKamiStores';

import { readShipments } from "@/lib/finKamiShipmentStorage";

export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET(req: NextRequest) {
  const user = verifyAuthToken(req.cookies.get(AUTH_COOKIE)?.value);
  if (!user?.sub || !user.tokoId || (user.role !== 'admin' && !user.roles?.includes('admin'))) return json({ error: 'Khusus admin ERP.' }, 403);
  try {
    const mapping = await getStoreMapping(pilot.id);
    const target = mapping && resolveStoreMapping(mapping, await getMarketplaceToko());
    if (!target) return json({ error: 'Atur pemetaan toko FinKami pilot terlebih dahulu.' }, 422);
    const snapshot = await readWarehouseSync();
    const store = snapshot?.stores.find(s => s.id === pilot.id && marketplaceKey(s.marketplace) === marketplaceKey(target.marketplace));
    if (!store?.batch) return json({ error: 'Belum ada hasil sinkronisasi gudang untuk toko ini.' }, 503);
    const { batch } = store;
    const orders = batch.orders.map(order => ({ ...order, marketplace: target.marketplace, storeId: target.id }));
    return json({ date: `${batch.from} s/d ${batch.to}`, syncedAt: batch.syncedAt, stale: store.failed || Date.now() - Date.parse(batch.syncedAt) > 15 * 60_000, store: target, orders, shipments: await readShipments(user, target.id) });
  } catch { return json({ error: 'Penarikan FinKami gagal atau data tidak lengkap (maks. 500 baris per hari).' }, 502); }
}
