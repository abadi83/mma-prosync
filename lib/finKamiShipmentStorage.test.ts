import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { readShipments, saveShipments } from './finKamiShipmentStorage';

const mock = vi.hoisted(() => ({ home: '' }));
vi.mock('node:os', async importOriginal => ({ ...await importOriginal<typeof import('node:os')>(), homedir: () => mock.home }));

it('persists a batch across requests and isolates account, tenant and store', async () => {
  mock.home = await mkdtemp(join(tmpdir(), 'mma-shipments-'));
  try {
    const owner = { sub: 'admin-a', tokoId: 'tenant-a' };
    const row = { storeId: 'store-a', marketplace: 'Shopee', orderId: '001', tracking: 'R1', courier: 'Kurir' };
    await saveShipments(owner, row.storeId, [row]);
    expect(await readShipments({ ...owner }, row.storeId)).toEqual([row]);
    expect(await readShipments({ ...owner, sub: 'admin-b' }, row.storeId)).toEqual([]);
    expect(await readShipments({ ...owner, tokoId: 'tenant-b' }, row.storeId)).toEqual([]);
    expect(await readShipments(owner, 'store-b')).toEqual([]);
    await saveShipments(owner, row.storeId, [{ ...row, tracking: 'R2' }]);
    expect(await readShipments(owner, row.storeId)).toEqual([{ ...row, tracking: 'R2' }]);
  } finally { await rm(mock.home, { recursive: true, force: true }); }
});
