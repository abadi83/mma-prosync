import type { ErpStore } from './finKamiStores';

export const shipmentSessionKey = 'mma_finkami_shipment_pilot';
export function parseShipmentUpload(rows: unknown[][], store: ErpStore) {
  const headers = (rows[0] ?? []).map(v => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, ''));
  const find = (...aliases: string[]) => headers.findIndex(h => aliases.includes(h));
  const id = find('nopesanan', 'nomorpesanan', 'orderid', 'ordernumber', 'orderno', 'ordersn');
  const tracking = find('noresi', 'nomorresi', 'trackingcode', 'trackingcodefm', 'trackingnumber', 'trackingid', 'resi');
  const courier = find('kurir', 'opsipengiriman', 'shippingprovider', 'shippingproviderfm', 'logisticsprovider', 'courier');
  if ([id, tracking, courier].some(i => i < 0)) throw new Error('File harus punya kolom nomor pesanan, resi, dan kurir.');
  const text = (v: unknown) => typeof v === 'string' ? v.trim() : '';
  const result = rows.slice(1).flatMap(row => {
    if (!text(row[id]) || !text(row[tracking]) || !text(row[courier])) return [];
    return [{ marketplace: store.marketplace, storeId: store.id, orderId: text(row[id]), tracking: text(row[tracking]), courier: text(row[courier]) }];
  });
  if (!result.length) throw new Error('Tidak ada baris lengkap. Simpan nomor pesanan dan resi sebagai teks di Excel.');
  return result;
}
