import { isPerluProses } from './kurir';

type Source = { storeId: string; name: string; marketplace: string; failed: boolean; orders?: readonly { orderId: string; status: string }[] };

export function summarizeFinKamiStores(sources: readonly Source[]) {
  const groups = new Map<string, { name: string; marketplace: string; incomplete: boolean; statuses: Map<string, Set<boolean>> }>();
  for (const source of sources) {
    const group = groups.get(source.storeId) ?? { name: source.name, marketplace: source.marketplace, incomplete: false, statuses: new Map() };
    groups.set(source.storeId, group);
    group.incomplete ||= source.failed || !source.orders;
    for (const order of source.orders ?? []) {
      const id = order.orderId.trim();
      if (!id) continue;
      const statuses = group.statuses.get(id) ?? new Set<boolean>();
      statuses.add(isPerluProses(order.status));
      group.statuses.set(id, statuses);
    }
  }
  return [...groups].map(([storeId, { name, marketplace, incomplete, statuses }]) => ({
    storeId, name, marketplace, incomplete, total: statuses.size,
    ready: [...statuses.values()].filter(s => s.size === 1 && s.has(true)).length,
    conflicts: [...statuses.values()].filter(s => s.size > 1).length,
  })).sort((a, b) => a.marketplace.localeCompare(b.marketplace) || a.name.localeCompare(b.name));
}
