import { describe, it, expect } from 'vitest';
import { normalizeEntries } from './stokOpnameService';

/**
 * normalizeEntries = gerbang input opname. Kalau ini longgar, stok master bisa
 * tertimpa angka sampah (NaN, negatif, SKU kosong) — jadi dijaga ketat.
 */
describe('normalizeEntries (stok opname)', () => {
  it('membuang baris tanpa sku atau qty tidak valid', () => {
    const hasil = normalizeEntries([
      { sku: '', stokFisik: 5 },
      { sku: 'A-1', stokFisik: -1 },
      { sku: 'A-2', stokFisik: 'abc' },
      { sku: 'A-3', stokFisik: 7 },
      null,
    ]);
    expect(hasil).toEqual([{ sku: 'A-3', stokFisik: 7, keterangan: '' }]);
  });

  it('membulatkan qty fisik ke bilangan bulat & memangkas spasi SKU', () => {
    const hasil = normalizeEntries([{ sku: '  SKU-9  ', stokFisik: 12.9 }]);
    expect(hasil).toEqual([{ sku: 'SKU-9', stokFisik: 12, keterangan: '' }]);
  });

  it('stok fisik 0 adalah nilai sah (barang habis), bukan "kosong"', () => {
    const hasil = normalizeEntries([{ sku: 'HABIS', stokFisik: 0 }]);
    expect(hasil).toHaveLength(1);
    expect(hasil[0].stokFisik).toBe(0);
  });

  it('duplikat SKU → entri terakhir menang (tidak dobel update)', () => {
    const hasil = normalizeEntries([
      { sku: 'A', stokFisik: 3 },
      { sku: 'A', stokFisik: 9 },
    ]);
    expect(hasil).toHaveLength(1);
    expect(hasil[0].stokFisik).toBe(9);
  });

  it('memotong keterangan panjang ke 255 karakter', () => {
    const hasil = normalizeEntries([{ sku: 'A', stokFisik: 1, keterangan: 'x'.repeat(400) }]);
    expect(hasil[0].keterangan).toHaveLength(255);
  });

  it('input bukan array → kosong (tidak melempar error)', () => {
    expect(normalizeEntries(undefined)).toEqual([]);
    expect(normalizeEntries({ sku: 'A', stokFisik: 1 })).toEqual([]);
  });
});
