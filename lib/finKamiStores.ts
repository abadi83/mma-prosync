import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { FinKamiStore, StoreMapping } from '../app/lib/finKamiStores';

export const validStoreId = (id: unknown): id is string => typeof id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id);
const dir = () => join(homedir(), '.mma-prosync-secrets', 'store-mappings');
const file = (id: string) => join(dir(), `${id}.json`);

export async function getStoreMapping(id: string): Promise<StoreMapping | null> {
  if (!validStoreId(id)) return null;
  try { return JSON.parse(await readFile(file(id), 'utf8')); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null; throw error; }
}

export async function saveStoreMapping(mapping: StoreMapping) {
  if (!validStoreId(mapping.sourceId)) throw new Error('Invalid store ID');
  await mkdir(dir(), { recursive: true, mode: 0o700 });
  const temp = join(dir(), randomUUID());
  try {
    await writeFile(temp, JSON.stringify(mapping), { flag: 'wx', mode: 0o600 });
    await rename(temp, file(mapping.sourceId));
  } finally { await unlink(temp).catch(() => {}); }
}

export async function listFinKamiStores(key: string, strict = false): Promise<FinKamiStore[]> {
  const res = await fetch('https://api.finkami.com/stores', { headers: { Authorization: `Bearer ${key}` }, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error('FinKami stores unavailable');
  const { data } = await res.json();
  if (!Array.isArray(data)) throw new Error('Invalid store list');
  const valid = data.filter(s => validStoreId(s?.id) && typeof s.name === 'string' && typeof s.marketplace === 'string');
  if (strict && (valid.length !== data.length || new Set(valid.map(s => s.id.toLowerCase())).size !== valid.length)) throw new Error('Invalid store list');
  return valid
    .map(({ id, name, marketplace }) => ({ id, name, marketplace }));
}
