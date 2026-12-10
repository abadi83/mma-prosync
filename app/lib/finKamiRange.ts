import { pilot, type readFinKamiPages } from './finKamiPreview';

export type FinKamiBatch = ReturnType<typeof readFinKamiPages>;
export type FinKamiDay = FinKamiBatch & { target: typeof pilot };

export function payoutDays(from: string, to: string, maxDays = 7) {
  const parse = (date: string) => {
    const time = Date.parse(`${date}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date) throw new Error('Pilih tanggal awal dan akhir yang valid.');
    return time;
  };
  const start = parse(from), end = parse(to), day = 86_400_000;
  if (start > end) throw new Error('Tanggal akhir tidak boleh sebelum tanggal awal.');
  if ((end - start) / day >= maxDays) throw new Error(`Rentang maksimal ${maxDays} hari per toko.`);
  return Array.from({ length: (end - start) / day + 1 }, (_, i) => new Date(start + i * day).toISOString().slice(0, 10));
}

export async function loadPayoutRange(from: string, to: string, storeId: string, load: (date: string) => Promise<FinKamiDay>) {
  const dates = payoutDays(from, to);
  const orders: FinKamiBatch['orders'] = [];
  const ids = new Set<string>();
  let skipped = 0;
  let target: typeof pilot | undefined;
  for (const date of dates) {
    try {
      const daily = await load(date);
      if (daily.from !== date || daily.to !== date || daily.target?.id !== storeId ||
        (target && (target.toko !== daily.target.toko || target.marketplace !== daily.target.marketplace))) {
        throw new Error('Periode atau pemetaan toko tidak sesuai.');
      }
      for (const order of daily.orders) {
        if (order.date !== date || ids.has(order.id)) throw new Error('Tanggal pesanan tidak sesuai atau nomor pesanan ganda.');
        ids.add(order.id);
        orders.push(order);
      }
      target = daily.target;
      skipped += daily.skipped;
    } catch (error) {
      throw new Error(`Gagal mengambil ${date}: ${error instanceof Error ? error.message : 'Kesalahan tidak diketahui.'} Total periode tidak ditampilkan.`);
    }
  }
  if (!target) throw new Error('Tidak ada respons toko.');
  return { batch: { from, to, orders, skipped }, dates, target };
}
