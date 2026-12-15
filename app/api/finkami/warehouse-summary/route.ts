import { NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIE, verifyAuthToken } from '@/app/lib/authToken';
import { marketplaceKey, resolveStoreMapping } from '@/app/lib/finKamiStores';
import { summarizeFinKamiStores } from '@/app/lib/finKamiStoreSummary';
import { getMarketplaceToko } from '@/app/services/marketplaceTokoService';
import { getStoreMapping } from '@/lib/finKamiStores';
import { readWarehouseSync } from '@/lib/finKamiWarehouseSync';

import { getAllSku } from '@/app/services/skuMasterService';
import { estimateWarehouse } from '@/app/lib/finKamiWarehouseEstimate';

export const dynamic = 'force-dynamic';
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
export async function GET(req: NextRequest) {
  const user = verifyAuthToken(req.cookies.get(AUTH_COOKIE)?.value);
  if (!user?.tokoId || (user.role !== 'admin' && !user.roles?.includes('admin'))) return json({ error: 'Khusus admin ERP.' }, 403);
  try {
    const snapshot = await readWarehouseSync();
    if (!snapshot) return json({ error: 'Belum ada hasil polling gudang.' }, 503);
    const master = await getMarketplaceToko(user.tokoId);
    const sources = await Promise.all(snapshot.stores.map(async source => {
      const mapping = await getStoreMapping(source.id);
      const target = mapping && marketplaceKey(source.marketplace) === mapping.marketplace && resolveStoreMapping(mapping, master);
      return target ? { storeId: target.id, name: target.nama, marketplace: target.marketplace, failed: source.failed || Date.now() - Date.parse(source.batch?.syncedAt ?? '') > 900_000, orders: source.batch?.orders } : null;
    }));
    const mapped = sources.flatMap(s => s ? [s] : []);
    const estimate = req.nextUrl.searchParams.get('detail') === '1' ? estimateWarehouse(mapped, await getAllSku(user.tokoId)) : undefined;
    return json({ estimate, stores: summarizeFinKamiStores(sources.flatMap(s => s ? [s] : [])), attemptedAt: snapshot.attemptedAt, incomplete: snapshot.discoveryFailed || sources.some(s => !s) });
  } catch { return json({ error: 'Ringkasan FinKami tidak dapat dimuat.' }, 503); }
}
