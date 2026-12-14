import { NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIE, verifyAuthToken } from '@/app/lib/authToken';
import { resolveStoreMapping, marketplaceKey } from '@/app/lib/finKamiStores';
import { pilot } from '@/app/lib/finKamiPreview';
import { getMarketplaceToko } from '@/app/services/marketplaceTokoService';
import { getFinKamiKey } from '@/lib/finKamiSecret';
import { getStoreMapping } from '@/lib/finKamiStores';

export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET(req: NextRequest) {
  const user = verifyAuthToken(req.cookies.get(AUTH_COOKIE)?.value);
  if (!user || (user.role !== 'admin' && !user.roles?.includes('admin'))) return json({ error: 'Khusus admin ERP.' }, 403);
  try {
    const key = await getFinKamiKey();
    const mapping = await getStoreMapping(pilot.id);
    const master = await getMarketplaceToko();
    const target = mapping && resolveStoreMapping(mapping, master);
    if (!key || !target) return json({ error: 'Atur kunci dan pemetaan toko FinKami pilot terlebih dahulu.' }, 422);
    const alias = (name: string) => (name.split('—')[1]?.trim() || name.trim()).toLowerCase();
    if (master.filter(s => marketplaceKey(s.marketplace) === marketplaceKey(target.marketplace) && alias(s.nama) === alias(target.nama)).length !== 1) {
      return json({ error: 'Nama toko pada hasil upload ambigu.' }, 422);
    }
    const date = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
    const params = new URLSearchParams({ from: date, to: date, date_basis: 'order_date', per_page: '50', page: '1' });
    const signal = AbortSignal.timeout(25_000);
    const orders = [];
    const seen = new Set<string>();
    let pages = 1;
    let total: number | undefined;
    let count = 0;
    for (let page = 1; page <= pages; page++) {
      params.set('page', String(page));
      const res = await fetch(`https://api.finkami.com/stores/${pilot.id}/orders?${params}`, { headers: { Authorization: `Bearer ${key}` }, cache: 'no-store', redirect: 'error', signal });
      if (!res.ok) throw new Error();
      const { data } = await res.json();
      const pg = data?.pagination;
      const n = pg?.total_rows === 0 && pg.total_pages === 0 ? 1 : pg?.total_pages;
      if (data?.store?.id !== pilot.id || typeof data.store.marketplace !== 'string' || marketplaceKey(data.store.marketplace) !== marketplaceKey(target.marketplace) || data.date_basis !== 'order_date' || data.period?.from !== date || data.period?.to !== date || pg?.page !== page || !Number.isInteger(n) || n < 1 || n > 10 || !Number.isInteger(pg.total_rows) || pg.total_rows < 0 || pg.total_rows > 500 || !Array.isArray(data.orders)) throw new Error();
      if (page === 1) { pages = n; total = pg.total_rows; }
      if (n !== pages || total !== pg.total_rows) throw new Error();
      count += data.orders.length;
      for (const row of data.orders) {
        if (row?.row_type !== 'order') continue;
        const id = typeof row.order_id === 'string' ? row.order_id.trim() : '';
        if (!id || seen.has(id)) throw new Error();
        seen.add(id);
        const items = (Array.isArray(row.items) ? row.items : []).map((item: { sku?: unknown; actual_quantity?: unknown } | null) => ({ sku: typeof item?.sku === 'string' ? item.sku : '', qty: typeof item?.actual_quantity === 'number' ? item.actual_quantity : 0 }));
        orders.push({ marketplace: target.marketplace, storeId: target.id, orderId: id, status: typeof row.status === 'string' ? row.status : '', items, itemsComplete: row.more_items === 0 });
      }
    }
    if (count !== total) throw new Error();
    return json({ date, store: target, orders });
  } catch { return json({ error: 'Penarikan FinKami gagal atau data tidak lengkap (maks. 500 baris per hari).' }, 502); }
}
