import { describe, expect, it } from 'vitest';
import { buildHandoverReport, normalizeResi, summarizeLargeHandovers, type HandoverRow } from './handoverReport';

const row = (overrides: Partial<HandoverRow> = {}): HandoverRow => ({
  noResi: 'RES1', noPesanan: 'ORD1', kurir: 'JNE', marketplace: 'Shopee', namaToko: 'Toko',
  statusPesanan: 'Selesai', handoverId: 'HO1', handoverAt: '2026-10-31T17:00:00Z', ...overrides,
});

describe('handover report', () => {
  it('menggabungkan SKU berdasarkan resi dan memakai batas bulan WIB', () => {
    const index = buildHandoverReport([row(), row({ noResi: ' res1 ', jenisPaket: 'Besar' }), row({ noResi: 'RES2', jenisPaket: 'Besar', handoverAt: '2026-10-31T16:59:59Z' })]);
    expect(index.get(normalizeResi(' res1 '))?.statusPesanan).toBe('Selesai');
    expect(summarizeLargeHandovers(index.values(), '2026-11')).toEqual({ total: 1, days: [['2026-11-01', 1]], withoutDate: 0 });
  });

  it('memakai handover terakhir dan tidak menghitung resi tanpa tanggal valid', () => {
    const index = buildHandoverReport([
      row({ jenisPaket: 'Besar', handoverId: 'HO2', handoverAt: '2026-12-01T00:00:00Z' }),
      row({ jenisPaket: 'Besar' }), row({ noResi: 'RES2', jenisPaket: 'Besar', handoverAt: '' }),
      row({ noResi: 'RES3', handoverId: undefined }), row({ noResi: '-', jenisPaket: 'Besar' }),
    ]);
    expect(index.size).toBe(2);
    expect(index.get('RES1')?.handoverId).toBe('HO2');
    expect(summarizeLargeHandovers(index.values(), '2026-11')).toEqual({ total: 0, days: [], withoutDate: 1 });
  });
});
