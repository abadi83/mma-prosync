export type FinKamiStore = { id: string; name: string; marketplace: string };
export type ErpStore = { id: string; nama: string; marketplace: string };
export type StoreMapping = { sourceId: string; marketplace: string; targetId: string };

export function marketplaceKey(value: string) {
  const key = value.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (key === 'tiktokshop') return 'tiktok';
  return key;
}

export function resolveStoreMapping(mapping: StoreMapping, stores: ErpStore[]) {
  return stores.find(s => s.id === mapping.targetId && marketplaceKey(s.marketplace) === mapping.marketplace);
}

export function suggestStores(source: FinKamiStore, stores: ErpStore[]) {
  const market = marketplaceKey(source.marketplace);
  const normalize = (value: string) => value.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(market === 'tiktok' ? /\btik\s*tok(?:\s+shop)?\b/g : new RegExp(`\\b${market}\\b`, 'g'), '')
    .replace(/\bofficial\s+store\b|\bofficial\b/g, '').replace(/\s+/g, ' ').trim();
  if (!market || market === 'manual') return [];
  const name = normalize(source.name);
  return stores.filter(s => marketplaceKey(s.marketplace) === market).map(store => {
    const target = normalize(store.nama);
    const a = name.replace(/ /g, ''), b = target.replace(/ /g, '');
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + Number(a[i - 1] !== b[j - 1]));
      row = next;
    }
    const score = a && b ? 1 - row[b.length] / Math.max(a.length, b.length) : 0;
    return { store, score };
  }).sort((a, b) => b.score - a.score || a.store.nama.localeCompare(b.store.nama));
}
