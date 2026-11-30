import { describe, expect, it } from 'vitest';
import { bisaCairkan, jurnalPencairan, normalizeTokoKey, type PencairanEntry } from './pencairan';

it('posts only new withdrawals once, as a transfer from receivables to bank', () => {
  const old = { id: 'old', tanggal: '2026-11-30', marketplace: 'Shopee', tokoId: 'shopee||toko', tokoNama: 'Toko', jumlah: 100, keterangan: '' };
  const entry: PencairanEntry = { ...old, id: 'new', jurnalOtomatis: true, tanggal: '2026-12-01' };
  const rows = jurnalPencairan([old, entry, entry], []);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ referensi: 'pencairan:new', tanggal: '2026-12-01', akunDebitId: '1-1000', akunKreditId: '1-1100', nominal: 100 });
  expect(jurnalPencairan([entry], rows)).toEqual([]);
  expect(jurnalPencairan([old], [])).toEqual([]);
});

describe('pencairan marketplace', () => {
  it('matches legacy casing and spacing without merging marketplaces', () => {
    expect(normalizeTokoKey(' Shopee || SINK  AND SHOWER ')).toBe('shopee||sink and shower');
    expect(normalizeTokoKey('TikTok Shop||Sink and Shower')).not.toBe('shopee||sink and shower');
  });

  it('allows an exact withdrawal but never more than either balance', () => {
    expect(bisaCairkan(100, 100, 100)).toBe(true);
    expect(bisaCairkan(101, 100, 200)).toBe(false);
    expect(bisaCairkan(101, 200, 100)).toBe(false);
    expect(bisaCairkan(1, 200, -1)).toBe(false);
    expect(bisaCairkan(0.5, 100, 100)).toBe(false);
  });
});