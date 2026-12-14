import { expect, it } from 'vitest';
import { reconcileFinKamiWarehouse } from './finKamiWarehouseMatch';

it('separates number matches, readiness and unmatched orders on both sides', () => {
  const identity = { marketplace: 'Shopee', storeId: 'A', orderId: '001' };
  const order = { ...identity, status: 'Perlu Dikirim', itemsComplete: true, items: [{ sku: 'SKU', qty: 1 }] };
  const shipment = { ...identity, tracking: 'R1', courier: 'Kurir' };
  const fileOnly = { ...shipment, orderId: '004', tracking: 'R4' };
  const result = reconcileFinKamiWarehouse([order, { ...order, orderId: '002', status: 'Batal' }, { ...order, orderId: '003' }], [shipment, { ...shipment, orderId: '002', tracking: 'R2' }, { ...shipment, orderId: '003', storeId: 'B', tracking: 'R3' }, fileOnly, fileOnly]);
  expect(result.rows.map(row => [row.inFile, row.result.status])).toEqual([[true, 'matched'], [true, 'not_ready'], [false, 'missing_shipment']]);
  expect(result).toMatchObject({ matchedNumbers: 2, ready: 1, fileOnly: ['003', '004'] });
});
