import { describe, expect, it } from 'vitest';
import { read, write } from 'xlsx';
import { buildRakGudangWorkbook } from '@/app/lib/rakGudangExport';

describe('ekspor denah rak', () => {
  it('menyimpan total rak, posisi SKU, dan susun kosong di Excel', () => {
    const workbook = buildRakGudangWorkbook([
      { id: 'a', nomor: '01', nama: 'Dekat pintu', posisi: 1, skus: [
        { id: 'x', ambalan: 2, sku: '0007', namaSku: 'Produk', catatan: 'Depan' },
      ] },
      { id: 'b', nomor: 'B', nama: '', posisi: 2, skus: [] },
    ]);
    const { Sheets: sheets } = read(write(workbook, { type: 'array', bookType: 'xlsx' }), { type: 'array' });
    expect(sheets['Ringkasan Rak'].B1.v).toBe(2);
    expect(sheets['Ringkasan Rak'].B3.v).toBe(1);
    expect(sheets['Ringkasan Rak'].C7.v).toBe(0);
    const detail = sheets['Posisi SKU'];
    expect(detail.A3.v).toBe('01');
    expect(detail.C3.v).toBe('S2');
    expect(detail.E3.v).toBe('0007');
    expect(detail.G3.v).toBe('Depan');
    expect(detail.C11.v).toBe('S5');
    expect(detail.D11.v).toBe(0);
  });
});
