import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { readFinKamiPages } from '../app/lib/finKamiPreview';
import { marketplaceKey } from '../app/lib/finKamiStores';
import { getFinKamiKey } from './finKamiSecret';
import { getStoreMapping, listFinKamiStores, validStoreId } from './finKamiStores';

const dir = () => join(homedir(), '.mma-prosync-secrets');
const snapshot = () => join(dir(), 'finkami-preview-latest.json');
export function yesterdayWib(now = new Date()) {
  return new Date(now.getTime() + (7 - 24) * 3600_000).toISOString().slice(0, 10);
}

type StoreResult = { id: string; name: string; marketplace: string } & (
  { status: 'done'; orders: number; amount: number; fees: number; income: number; skipped: number } |
  { status: 'unmapped' | 'failed'; reason: string }
);
export type FinKamiSnapshot = { date: string; pulledAt: string; stores: StoreResult[]; error?: string };

export async function readScheduledPreview(): Promise<FinKamiSnapshot | null> {
  try { return JSON.parse(await readFile(snapshot(), 'utf8')); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null; throw error; }
}

export async function pullScheduledPreview(now = new Date()) {
  const date = yesterdayWib(now);
  const result: FinKamiSnapshot = { date, pulledAt: now.toISOString(), stores: [] };
  try {
    const key = await getFinKamiKey();
    if (!key) throw new Error('Missing key');
    const sources = await listFinKamiStores(key, true);
    if (!sources.length) result.error = 'Tidak ada toko yang tersedia dari FinKami.';
    for (const store of sources) {
      try {
        const mapping = await getStoreMapping(store.id);
        if (mapping?.sourceId !== store.id || !validStoreId(mapping.targetId) || mapping.marketplace !== marketplaceKey(store.marketplace)) {
          result.stores.push({ ...store, status: 'unmapped', reason: 'Pemetaan toko belum tersedia atau tidak sesuai.' });
          continue;
        }
        const signal = AbortSignal.timeout(30_000);
        const params = new URLSearchParams({ from: date, to: date, date_basis: 'payout_date', per_page: '50', page: '1' });
        const read = async () => {
          const response = await fetch(`https://api.finkami.com/stores/${store.id}/orders?${params}`, {
            headers: { Authorization: `Bearer ${key}` }, redirect: 'error', cache: 'no-store', signal,
          });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return response.json();
        };
        const first = await read();
        const pg = first?.data?.pagination;
        if (pg?.total_rows === 0 && pg.total_pages === 0) pg.total_pages = 1;
        if (!Number.isInteger(pg?.total_pages) || pg.total_pages < 1 || pg.total_pages > 10 || !Number.isInteger(pg.total_rows) || pg.total_rows < 0 || pg.total_rows > 500) {
          result.stores.push({ ...store, status: 'failed', reason: 'Paginasi tidak valid atau melampaui batas 500 baris.' });
          continue;
        }
        const pages = [first];
        for (let page = 2; page <= pg.total_pages; page++) {
          params.set('page', String(page));
          pages.push(await read());
        }
        const batch = readFinKamiPages(pages.map(p => JSON.stringify(p)), { id: store.id, toko: store.name, marketplace: store.marketplace });
        if (batch.from !== date || batch.to !== date) throw new Error('Wrong date');
        const totals = batch.orders.reduce((sum, order) => ({ amount: sum.amount + order.amount, fees: sum.fees + order.fees, income: sum.income + order.income }), { amount: 0, fees: 0, income: 0 });
        if (!Object.values(totals).every(Number.isFinite)) throw new Error('Invalid totals');
        result.stores.push({ ...store, status: 'done', orders: batch.orders.length, ...totals, skipped: batch.skipped });
      } catch {
        result.stores.push({ ...store, status: 'failed', reason: 'Penarikan gagal atau respons FinKami tidak lolos validasi.' });
      }
    }
  } catch { result.error = 'Kunci atau daftar toko FinKami tidak dapat dibaca.'; }
  await mkdir(dir(), { recursive: true, mode: 0o700 });
  const temp = join(dir(), randomUUID());
  try {
    await writeFile(temp, JSON.stringify(result), { flag: 'wx', mode: 0o600 });
    await rename(temp, snapshot());
  } finally { await unlink(temp).catch(() => {}); }
  return result;
}
