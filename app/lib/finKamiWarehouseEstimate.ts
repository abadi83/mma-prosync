import { isPerluProses } from './kurir';

type Order = { orderId: string; status: string; itemsComplete: boolean; items: readonly { sku: string; qty: number }[] };
export function estimateWarehouse(sources: readonly { storeId: string; failed: boolean; orders?: readonly Order[] }[], catalog: readonly { sku: string; hargaJual: number }[]) {
  const prices = new Map<string, number>();
  for (const entry of catalog) {
    const sku = entry.sku.trim();
    if (!sku) continue;
    prices.set(sku, prices.has(sku) ? 0 : Number(entry.hargaJual));
  }
  const groups = new Map<string, Map<string, Order & { conflict?: boolean }>>();
  const signature = (order: Order) => JSON.stringify([order.status.trim().toLowerCase(), order.itemsComplete, order.items.map(i => JSON.stringify([i.sku.trim(), i.qty])).sort()]);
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
    const items = order.items.map(item => {
      const price = prices.get(item.sku.trim());
      return { ...item, price: price && Number.isFinite(price) && price > 0 ? price : null };
    });
    const value = items.reduce((sum, item) => sum + item.qty * (item.price ?? 0), 0);
    const total = ready && order.itemsComplete && items.length && items.every(i => i.price !== null && Number.isSafeInteger(i.qty) && i.qty > 0) && Number.isFinite(value) ? value : null;
    return { orderId: order.orderId, status: order.conflict ? 'Perlu ditinjau (data FinKami berbeda)' : order.status, items, ready, total };
  }) }));
}
