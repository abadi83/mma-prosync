import { expect, it } from 'vitest';
import { warehouseDates } from '../../lib/finKamiWarehouseSync';
import { matchFinKamiWarehouse } from './finKamiWarehouseMatch';
import { advancePilot } from './finKamiPilotStage';

it('includes the previous two dates across midnight WIB', () => {
  expect(warehouseDates(new Date('2026-12-31T17:00:00Z'))).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
});

it('allows a ready order without a shipment to start simulation by order number only', () => {
  const order = { marketplace: 'Shopee', storeId: 'A', orderId: '001', status: 'Perlu Dikirim', itemsComplete: true, items: [{ sku: 'SKU', qty: 1 }] };
  const match = matchFinKamiWarehouse(order, [], true);
  expect(match.status).toBe('matched');
  if (match.status !== 'matched') throw new Error('Expected a ready order');
  expect(advancePilot(0, 'scan', match.order, '001').stage).toBe(1);
  expect(advancePilot(0, 'scan', match.order, '001', 'WRONG').stage).toBe(0);
  expect(matchFinKamiWarehouse({ ...order, status: 'Batal' }, [], true).status).toBe('not_ready');
});
