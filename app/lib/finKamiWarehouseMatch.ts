import { marketplaceKey } from './finKamiStores';
import { isPerluProses } from './kurir';

type Identity = { marketplace: string; storeId: string; orderId: string };
type Shipment = Identity & { tracking: string; courier: string };
type Order = Identity & { status: string; items: readonly { sku: string; qty: number }[]; itemsComplete: boolean };

const identityKey = (row: Identity) => JSON.stringify([marketplaceKey(row.marketplace), row.storeId.trim(), row.orderId.trim()]);

export function reconcileFinKamiWarehouse(orders: readonly Order[], shipments: readonly Shipment[], allowMissingShipment = false) {
  const orderKeys = new Set(orders.map(identityKey));
  const shipmentKeys = new Set(shipments.map(identityKey));
  const rows = orders.map(order => ({ order, inFile: shipmentKeys.has(identityKey(order)), result: matchFinKamiWarehouse(order, shipments, allowMissingShipment) }));
  const fileOnly = [...new Set(shipments.filter(row => !orderKeys.has(identityKey(row))).map(row => row.orderId.trim()))].sort();
  return { rows, fileOnly, matchedNumbers: rows.filter(row => row.inFile).length, ready: rows.filter(row => row.result.status === 'matched').length };
}


export function matchFinKamiWarehouse<T extends Order>(order: T, shipments: readonly Shipment[], allowMissingShipment = false) {
  const marketplace = marketplaceKey(order.marketplace);
  const storeId = order.storeId.trim();
  const orderId = order.orderId.trim();
  if (!marketplace || !storeId || !orderId) return { status: 'invalid_identity' } as const;
  if (!isPerluProses(order.status)) return { status: 'not_ready' } as const;
  if (!order.itemsComplete || !order.items.length || order.items.some(item => !item.sku.trim() || !Number.isSafeInteger(item.qty) || item.qty < 1)) {
    return { status: 'invalid_items' } as const;
  }
  const matching = shipments.filter(row => marketplaceKey(row.marketplace) === marketplace && row.storeId.trim() === storeId && row.orderId.trim() === orderId);
  const tracking = new Set(matching.map(row => row.tracking.trim()).filter(Boolean));
  const couriers = new Set(matching.map(row => row.courier.trim()).filter(Boolean));
  if (tracking.size > 1 || couriers.size > 1) return { status: 'shipment_conflict' } as const;
  if (!matching.some(row => row.tracking.trim() && row.courier.trim())) return allowMissingShipment ? { status: 'matched', order: { ...order, tracking: '', courier: '' } } as const : { status: 'missing_shipment' } as const;
  const [resi] = tracking;
  const [kurir] = couriers;
  if (shipments.some(row => row.tracking.trim() === resi && (marketplaceKey(row.marketplace) !== marketplace || row.storeId.trim() !== storeId || row.orderId.trim() !== orderId))) {
    return { status: 'shipment_conflict' } as const;
  }
  return { status: 'matched', order: { ...order, tracking: resi, courier: kurir } } as const;
}
