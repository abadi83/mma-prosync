import { expect, it } from 'vitest';
import { estimateWarehouse } from './finKamiWarehouseEstimate';

it('counts identical orders once and excludes missing prices, conflicts and stale stores', () => {
  const order = { orderId: '1', status: 'Perlu Dikirim', itemsComplete: true, items: [{ sku: 'A', qty: 2 }] };
  const source = { storeId: 'a', failed: false, orders: [order, { ...order, orderId: '2', items: [{ sku: 'B', qty: 1 }] }, { ...order, orderId: '3' }] };
  const result = estimateWarehouse([source, { ...source, orders: [order, { ...order, orderId: '3', status: 'Batal' }] }, { ...source, storeId: 'b', failed: true }], [{ sku: 'A', hargaJual: 100 }]);
  expect(result).toHaveLength(1);
  expect(result[0].orders.map(o => o.total)).toEqual([200, null, null]);
  expect(result[0].orders[2].ready).toBe(false);
});
