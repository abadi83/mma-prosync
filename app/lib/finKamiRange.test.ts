import { expect, it, vi } from 'vitest';
import { pilot } from './finKamiPreview';
import { loadPayoutRange, payoutDays } from './finKamiRange';

const emptyDay = (date: string) => ({ from: date, to: date, orders: [], skipped: 0, target: pilot });

it('counts both endpoints across months and rejects invalid ranges', () => {
  expect(payoutDays('2026-11-30', '2026-12-06')).toHaveLength(7);
  expect(payoutDays('2026-12-01', '2026-12-01')).toEqual(['2026-12-01']);
  expect(() => payoutDays('2026-12-01', '2026-12-08')).toThrow('maksimal 7');
  expect(() => payoutDays('2026-12-02', '2026-12-01')).toThrow('sebelum');
  expect(() => payoutDays('2026-02-30', '2026-03-03')).toThrow('valid');
});

it('preserves empty days and combines successful days in order', async () => {
  const load = vi.fn(async date => date === '2026-12-01' ? emptyDay(date) : {
    ...emptyDay(date), skipped: 1,
    orders: [{ id: 'A', date, orderDate: date, amount: 100, fees: 10, income: 90, items: [], moreItems: 0 }],
  });
  const result = await loadPayoutRange('2026-12-01', '2026-12-02', pilot.id, load);
  expect(result.dates).toEqual(['2026-12-01', '2026-12-02']);
  expect(result.batch).toMatchObject({ from: '2026-12-01', to: '2026-12-02', skipped: 1, orders: [{ id: 'A', income: 90 }] });
});

it('stops on the failed date and does not return partial totals', async () => {
  const load = vi.fn(async (date: string) => {
    if (date === '2026-12-02') throw new Error('Batas 500 baris');
    return emptyDay(date);
  });
  await expect(loadPayoutRange('2026-12-01', '2026-12-03', pilot.id, load)).rejects.toThrow('Gagal mengambil 2026-12-02: Batas 500 baris');
  expect(load).toHaveBeenCalledTimes(2);
});
