import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { marketplaceKey, type FinKamiStore } from '../app/lib/finKamiStores';
import { getFinKamiKey } from './finKamiSecret';
import { listFinKamiStores } from './finKamiStores';

type Order = { orderId: string; status: string; amount?: number | null; items: { sku: string; qty: number }[]; itemsComplete: boolean };
export function deduplicateWarehouseOrders(orders: readonly Order[]): Order[] {
  const unique = new Map<string, Order>();
  const conflicted = new Set<string>();
  const signature = (order: Order) => JSON.stringify([
    order.status.trim().toLowerCase(), order.itemsComplete, order.amount ?? null,
    order.items.map(({ sku, qty }) => JSON.stringify([sku.trim(), qty])).sort(),
  ]);
  for (const order of orders) {
    const previous = unique.get(order.orderId);
    if (!previous) unique.set(order.orderId, order);
    else if (signature(previous) !== signature(order)) conflicted.add(order.orderId);
  }
  return [...unique.values()].map(order => conflicted.has(order.orderId)
    ? { ...order, status: 'Perlu ditinjau (data FinKami berbeda)', items: [], itemsComplete: false }
    : order);
}

type Batch = { from: string; to: string; syncedAt: string; orders: Order[] };
type Snapshot = { attemptedAt: string; discoveryFailed: boolean; stores: (FinKamiStore & { failed: boolean; batch?: Batch })[] };
const directory = () => join(homedir(), '.mma-prosync-secrets');
const filename = () => join(directory(), 'warehouse-orders.json');
export const warehouseDates = (now: Date) => {
  const date = now.getTime() + 7 * 3600_000;
  return [2, 1, 0].map(offset => new Date(date - offset * 86400_000).toISOString().slice(0, 10));
};

export async function readWarehouseSync(): Promise<Snapshot | null> {
  try { return JSON.parse(await readFile(filename(), 'utf8')); }
  catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; throw e; }
}

class RateLimited extends Error {}

async function pullDay(store: FinKamiStore, date: string, key: string) {
  const params = new URLSearchParams({ from: date, to: date, date_basis: 'order_date', per_page: '50' });
  let pages = 1, total = 0, count = 0;
  const orders: Order[] = [];
  for (let page = 1; page <= pages; page++) {
    params.set('page', String(page));
    await new Promise(resolve => setTimeout(resolve, 3200));
    const res = await fetch(`https://api.finkami.com/stores/${store.id}/orders?${params}`, { headers: { Authorization: `Bearer ${key}` }, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(12_000) });
    if (res.status === 429) throw new RateLimited();
    if (!res.ok) throw new Error('FinKami request failed');
    const { data } = await res.json();
    const p = data?.pagination;
    const n = p?.total_rows === 0 && p.total_pages === 0 ? 1 : p?.total_pages;
    if (data?.store?.id !== store.id || marketplaceKey(data.store.marketplace) !== marketplaceKey(store.marketplace) || data.date_basis !== 'order_date' || data.period?.from !== date || data.period?.to !== date || p?.page !== page || !Number.isInteger(n) || n < 1 || n > 10 || !Number.isInteger(p.total_rows) || p.total_rows < 0 || p.total_rows > 500 || !Array.isArray(data.orders)) throw new Error('Invalid FinKami page');
    if (page === 1) { pages = n; total = p.total_rows; }
    if (pages !== n || total !== p.total_rows) throw new Error('Pagination changed');
    count += data.orders.length;
    for (const row of data.orders) {
      if (row?.row_type !== 'order') continue;
      if (typeof row.order_id !== 'string' || !row.order_id.trim()) throw new Error('Missing order ID');
      const items: Order['items'] = (Array.isArray(row.items) ? row.items : []).map((item: { sku?: unknown; actual_quantity?: unknown } | null) => ({ sku: typeof item?.sku === 'string' ? item.sku : '', qty: typeof item?.actual_quantity === 'number' ? item.actual_quantity : 0 }));
      orders.push({ amount: typeof row.amount === 'number' && Number.isFinite(row.amount) && row.amount >= 0 ? row.amount : null, orderId: row.order_id.trim(), status: typeof row.status === 'string' ? row.status : '', items, itemsComplete: row.more_items === 0 });
    }
  }
  if (count !== total) throw new Error('Incomplete FinKami page');
  return orders;
}

export async function syncWarehouse(now = new Date()) {
  const previous = await readWarehouseSync();
  const attemptedAt = now.toISOString();
  const dates = warehouseDates(now);
  let stores: FinKamiStore[] = [];
  let key: string | undefined;
  let discoveryFailed = false;
  try {
    key = await getFinKamiKey();
    if (!key) throw new Error('Missing key');
    stores = await listFinKamiStores(key, true);
    if (!stores.length) throw new Error('Empty store list');
  } catch { discoveryFailed = true; }
  const result: Snapshot = { attemptedAt, discoveryFailed, stores: [] };
  if (discoveryFailed) result.stores = (previous?.stores ?? []).map(s => ({ ...s, failed: true }));
  let limited = false;
  if (!discoveryFailed) for (const store of stores) {
    const old = previous?.stores.find(s => s.id === store.id && marketplaceKey(s.marketplace) === marketplaceKey(store.marketplace));
    try {
      if (limited) throw new RateLimited();
      const orders = [];
      for (const date of dates) orders.push(...await pullDay(store, date, key!));
      result.stores.push({ ...store, failed: false, batch: { from: dates[0], to: dates[2], syncedAt: new Date().toISOString(), orders: deduplicateWarehouseOrders(orders) } });
    } catch (error) {
      if (error instanceof RateLimited) limited = true;
      result.stores.push({ ...store, failed: true, batch: old?.batch });
    }
  }
  await mkdir(directory(), { recursive: true, mode: 0o700 });
  const tmp = join(directory(), randomUUID());
  try { await writeFile(tmp, JSON.stringify(result), { flag: 'wx', mode: 0o600 }); await rename(tmp, filename()); }
  finally { await unlink(tmp).catch(() => {}); }
  return result;
}
