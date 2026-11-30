import type { AgregasiRow } from '../context/AgregasiContext';

export type HandoverRow = Pick<AgregasiRow, 'noResi' | 'noPesanan' | 'kurir' | 'marketplace' | 'namaToko' | 'statusPesanan' | 'jenisPaket' | 'handoverId' | 'handoverAt'>;

const wib = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' });
export const handoverDay = (date: Date) => Number.isFinite(date.getTime()) ? wib.format(date) : '';
export const normalizeResi = (resi: string) => resi.trim().toUpperCase();

export function buildHandoverReport(rows: readonly HandoverRow[]) {
  const byResi = new Map<string, HandoverRow>();
  for (const row of rows) {
    const key = normalizeResi(row.noResi || '');
    if (!key || key === '-' || !row.handoverId) continue;
    const previous = byResi.get(key);
    const time = Date.parse(row.handoverAt || '') || -Infinity;
    const previousTime = Date.parse(previous?.handoverAt || '') || -Infinity;
    if (!previous || time > previousTime) byResi.set(key, row);
    else if (row.handoverId === previous.handoverId) {
      byResi.set(key, {
        ...previous,
        jenisPaket: row.jenisPaket === 'Besar' ? 'Besar' : previous.jenisPaket || row.jenisPaket,
        statusPesanan: previous.statusPesanan || row.statusPesanan,
      });
    }
  }
  return byResi;
}

export function summarizeLargeHandovers(rows: Iterable<HandoverRow>, month: string) {
  const days = new Map<string, number>();
  let total = 0;
  let withoutDate = 0;
  for (const row of rows) {
    if (row.jenisPaket !== 'Besar') continue;
    const day = handoverDay(new Date(row.handoverAt || ''));
    if (!day) { withoutDate++; continue; }
    if (day.slice(0, 7) !== month) continue;
    days.set(day, (days.get(day) ?? 0) + 1);
    total++;
  }
  return { total, withoutDate, days: [...days].sort(([a], [b]) => b.localeCompare(a)) };
}
