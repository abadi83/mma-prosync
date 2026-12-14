import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { AuthTokenPayload } from '@/app/lib/authToken';

export type Shipment = { marketplace: string; storeId: string; orderId: string; tracking: string; courier: string };
type Owner = Pick<AuthTokenPayload, 'sub' | 'tokoId'>;
const dir = () => join(homedir(), '.mma-prosync-secrets', 'warehouse-shipments');
const file = (owner: Owner, storeId: string) => join(dir(), createHash('sha256').update(JSON.stringify([owner.tokoId, owner.sub, storeId])).digest('hex') + '.json');

export async function readShipments(owner: Owner, storeId: string): Promise<Shipment[]> {
  try { return JSON.parse(await readFile(file(owner, storeId), 'utf8')); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []; throw error; }
}

export async function saveShipments(owner: Owner, storeId: string, rows: Shipment[]) {
  await mkdir(dir(), { recursive: true, mode: 0o700 });
  const temp = join(dir(), randomUUID());
  try {
    await writeFile(temp, JSON.stringify(rows), { flag: 'wx', mode: 0o600 });
    await rename(temp, file(owner, storeId));
  } finally { await unlink(temp).catch(() => {}); }
}
