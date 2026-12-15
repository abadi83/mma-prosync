import { isPerluProses } from './kurir';

type Order = { orderId: string; status: string; amount?: number | null; itemsComplete: boolean; items: readonly { sku: string; qty: number }[] };
export function estimateWarehouse(sources: readonly { storeId: string; failed: boolean; orders?: readonly Order[] }[]) {
  const groups = new Map<string, Map<string, Order & { conflict?: boolean }>>();
  const signature = (order: Order) => JSON.stringify([order.status.trim().toLowerCase(), order.itemsComplete, order.amount ?? null, order.items.map(i => JSON.stringify([i.sku.trim(), i.qty])).sort()]);
  for (const source of sources) {
    if (source.failed || !source.orders || sources.some(s => s.storeId === source.storeId && (s.failed || !s.orders))) continue;
    const orders = groups.get(source.storeId) ?? new Map();
    groups.set(source.storeId, orders);
    for (const order of source.orders) {
      const previous = orders.get(order.orderId);
      if (!previous) orders.set(order.orderId, order);
      else if (!previous.conflict && signature(previous) !== signature(order)) orders.set(order.orderId, { ...previous, items: [], conflict: true });
    }
  }
  return [...groups].map(([storeId, orders]) => ({ storeId, orders: [...orders.values()].map(order => {
    const ready = !order.conflict && isPerluProses(order.status);
    const items = order.items;
    const total = ready && typeof order.amount === 'number' && Number.isFinite(order.amount) && order.amount >= 0 ? order.amount : null;
    return { orderId: order.orderId, status: order.conflict ? 'Perlu ditinjau (data FinKami berbeda)' : order.status, items, ready, total };
  }) }));
}
