import { expect, it } from 'vitest';
import { advancePilot } from './finKamiPilotStage';
import { matchFinKamiWarehouse } from './finKamiWarehouseMatch';

it('simulates one matched order through packing, rejecting incorrect and repeated scans', () => {
  const identity = { marketplace: 'Shopee', storeId: 'store', orderId: '001' };
  const match = matchFinKamiWarehouse({ ...identity, status: 'Perlu Dikirim', itemsComplete: true, items: [{ sku: 'FK', qty: 3 }] }, [{ ...identity, tracking: 'RESI', courier: 'Kurir' }]);
  if (match.status !== 'matched') throw new Error('Expected matched order');
  const { order } = match;
  expect(advancePilot(0, 'complete', order).stage).toBe(0);
  expect(advancePilot(0, 'scan', order, '001', 'WRONG')).toMatchObject({ stage: 0, error: expect.any(String) });
  let state = advancePilot(0, 'scan', order, '001', 'RESI');
  expect(state.stage).toBe(1);
  expect(advancePilot(state.stage, 'scan', order, 'RESI')).toMatchObject({ stage: 1, error: expect.any(String) });
  for (const expected of [2, 3, 4, 4]) {
    state = advancePilot(state.stage, 'complete', order);
    expect(state.stage).toBe(expected);
  }
});
