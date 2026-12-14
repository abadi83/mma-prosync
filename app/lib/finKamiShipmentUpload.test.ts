import { expect, it } from 'vitest';
import { parseShipmentUpload } from './finKamiShipmentUpload';
import { matchFinKamiWarehouse } from './finKamiWarehouseMatch';

it('uses the selected master ID and does not import order items', () => {
  const store = { id: 'master-a', nama: 'Nama baru', marketplace: 'Shopee' };
  const rows = [['Order ID', 'Tracking Number', 'Courier', 'SKU'], ['001', 'R1', 'Kurir', 'FILE'], ['002', 'R2', 'Kurir', 'FILE']];
  const shipments = parseShipmentUpload(rows, store);
  const order = { storeId: store.id, marketplace: store.marketplace, orderId: '001', status: 'Perlu Dikirim', itemsComplete: true, items: [{ sku: 'FIN', qty: 2 }] };
  expect(matchFinKamiWarehouse(order, shipments)).toEqual({ status: 'matched', order: { ...order, tracking: 'R1', courier: 'Kurir' } });
  expect(matchFinKamiWarehouse({ ...order, storeId: 'master-b' }, shipments).status).toBe('missing_shipment');
});

it('rejects a file without complete text identifiers', () => {
  const store = { id: 'master-a', nama: 'A', marketplace: 'Shopee' };
  expect(() => parseShipmentUpload([['Order ID', 'Resi', 'Kurir'], [123, 'R1', 'Kurir']], store)).toThrow();
});
