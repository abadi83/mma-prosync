import { marketplaceKey } from './finKamiStores';

export const pilot = { id: 'd1389211-c5ca-429c-9619-5c05ba36d57d', marketplace: 'Shopee', toko: 'Mitra Mulia Abadi' };

export function readFinKamiPages(files: string[], expected = pilot) {
  const pages = files.map(text => JSON.parse(text.replace(/^\uFEFF/, '')).data);
  const first = pages[0];
  if (!first || pages.some(d => d?.store?.id !== expected.id || marketplaceKey(d.store.marketplace ?? "") !== marketplaceKey(expected.marketplace) || d.date_basis !== 'payout_date')) {
    throw new Error('Gunakan respons toko FinKami yang dipilih dengan date_basis=payout_date.');
  }
  const { from, to } = first.period ?? {};
  const pg = first.pagination;
  const iso = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  if (!iso(from) || !iso(to) || from > to || !pg || pg.total_pages !== pages.length || pg.total_rows > 500 ||
      new Set(pages.map(d => d.pagination?.page)).size !== pages.length || pages.some(d =>
        d.period?.from !== from || d.period?.to !== to || !Number.isInteger(d.pagination?.page) ||
        d.pagination.page < 1 || d.pagination.page > pages.length || d.pagination.total_pages !== pg.total_pages ||
        d.pagination.total_rows !== pg.total_rows || d.pagination.per_page !== pg.per_page || !Array.isArray(d.orders))) {
    throw new Error('Pilih semua halaman dari periode dan ukuran halaman yang sama (maks. 500 baris).');
  }
  const raw: Record<string, unknown>[] = pages.flatMap(d => d.orders);
  if (raw.length !== pg.total_rows || raw.some(r => !r || typeof r.row_type !== 'string')) throw new Error('Respons FinKami tidak lengkap.');
  const orders = raw.filter(r => r.row_type === 'order' && r.estimated === false && iso(r.payout_date) && r.payout_date >= from && r.payout_date <= to).map(r => {
    const { order_id: id, payout_date: date, amount, fees, income } = r;
    const money = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
    if (typeof id !== 'string' || !id.trim() || !iso(date) || !money(amount) || !money(fees) || !money(income)) throw new Error('Ada pesanan dengan ID atau nominal tidak valid.');
    return { id: id.trim(), date, orderDate: r.order_date, amount, fees, income, items: r.items, moreItems: r.more_items };
  });
  if (new Set(orders.map(o => o.id)).size !== orders.length) throw new Error('Ada nomor pesanan ganda. Periksa halaman FinKami sebelum melanjutkan.');
  return { from, to, orders, skipped: raw.length - orders.length };
}

export function previewHpp(order: ReturnType<typeof readFinKamiPages>['orders'][number], master: ReadonlyMap<string, number>) {
  let total = 0;
  const missing = new Set<string>();
  if (order.moreItems !== 0 || !Array.isArray(order.items) || !order.items.length) missing.add('Rincian item tidak lengkap');
  for (const item of Array.isArray(order.items) ? order.items : []) {
    const sku = String(item?.sku ?? '').trim();
    const qty = item?.actual_quantity;
    const cost = master.get(sku);
    if (typeof qty !== 'number' || !Number.isFinite(qty) || qty < 0) missing.add(`${sku || 'Tanpa SKU'}: jumlah tidak valid`);
    else if (qty === 0) continue;
    else if (!sku || cost === undefined || !Number.isFinite(cost) || cost <= 0) missing.add(sku || 'Tanpa SKU');
    else total += qty * cost;
  }
  return { total: missing.size ? null : total, missing: [...missing] };
}
