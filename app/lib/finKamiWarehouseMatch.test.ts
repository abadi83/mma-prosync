import { describe, expect, it } from 'vitest';
import { matchFinKamiWarehouse } from './finKamiWarehouseMatch';

const order = { marketplace: 'TikTok Shop', storeId: 'A', orderId: '001', status: 'Perlu Dikirim', itemsComplete: true, items: [{ sku: 'FK', qty: 2 }] };
const shipment = { marketplace: 'TikTok', storeId: 'A', orderId: '001', tracking: 'RESI', courier: 'Kurir', items: [{ sku: 'MP', qty: 99 }] };

describe('matchFinKamiWarehouse', () => {
  it('enriches only shipment fields and keeps the FinKami items', () => {
    expect(matchFinKamiWarehouse(order, [shipment, shipment])).toEqual({ status: 'matched', order: { ...order, tracking: 'RESI', courier: 'Kurir' } });
  });
  it('does not match a different store or marketplace', () => {
    expect(matchFinKamiWarehouse(order, [{ ...shipment, storeId: 'B' }, { ...shipment, marketplace: 'Shopee' }]).status).toBe('missing_shipment');
  });
  it('blocks duplicate tracking across orders and split shipments', () => {
    expect(matchFinKamiWarehouse(order, [shipment, { ...shipment, orderId: '002' }]).status).toBe('shipment_conflict');
    expect(matchFinKamiWarehouse(order, [shipment, { ...shipment, tracking: 'OTHER' }]).status).toBe('shipment_conflict');
  });
  it('blocks cancelled orders, incomplete items and missing couriers', () => {
    expect(matchFinKamiWarehouse({ ...order, status: 'Batal' }, [shipment]).status).toBe('not_ready');
    expect(matchFinKamiWarehouse({ ...order, itemsComplete: false }, [shipment]).status).toBe('invalid_items');
    expect(matchFinKamiWarehouse(order, [{ ...shipment, courier: '' }]).status).toBe('missing_shipment');
  });
});
