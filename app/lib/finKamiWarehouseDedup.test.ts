import { expect, it } from 'vitest';
import { deduplicateWarehouseOrders } from '../../lib/finKamiWarehouseSync';
import { isPerluProses } from './kurir';

it('keeps identical orders once and holds only the conflicting order', () => {
  const order = { orderId: '001', status: 'Perlu Dikirim', itemsComplete: true, items: [{ sku: 'A', qty: 1 }, { sku: 'B', qty: 2 }] };
  const conflict = { ...order, orderId: '002' };
  const result = deduplicateWarehouseOrders([order, { ...order, items: [...order.items].reverse() }, conflict, { ...conflict, status: 'Batal' }]);
  expect(result).toHaveLength(2);
  expect(result[0]).toEqual(order);
  expect(result[1]).toMatchObject({ orderId: '002', itemsComplete: false, items: [] });
  expect(isPerluProses(result[1].status)).toBe(false);
});
