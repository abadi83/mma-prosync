import { expect, it } from 'vitest';
import { estimateWarehouse } from './finKamiWarehouseEstimate';

it('counts identical orders once and excludes missing amounts, conflicts and stale stores', () => {
  const order = { orderId: '1', status: 'Perlu Dikirim', amount: 200, itemsComplete: false, items: [{ sku: 'A', qty: 2 }] };
  const source = { storeId: 'a', failed: false, orders: [order, { ...order, orderId: '2', amount: undefined, items: [{ sku: 'B', qty: 1 }] }, { ...order, orderId: '3' }] };
  const result = estimateWarehouse([source, { ...source, orders: [order, { ...order, orderId: '3', amount: 300 }] }, { ...source, storeId: 'b', failed: true }]);
  expect(result).toHaveLength(1);
  expect(result[0].orders.map(o => o.total)).toEqual([200, null, null]);
  expect(result[0].orders[2].ready).toBe(false);
});
