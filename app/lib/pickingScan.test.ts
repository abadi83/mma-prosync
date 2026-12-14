import { describe, expect, it } from 'vitest';
import { resolvePickingScan } from './pickingScan';

const row = { noPesanan: 'ORDER-1', noResi: 'RESI-1', marketplace: 'Shopee', namaToko: 'Toko A', kurir: 'Kurir A', sku: 'SKU-A', kuantity: 2, statusPesanan: 'Perlu Dikirim' };

describe('preview scan picking', () => {
  it('finds all items by order, resi, or a matching pair', () => {
    const rows = [row, { ...row, sku: 'SKU-B' }];
    expect(resolvePickingScan(rows, ' ORDER-1 ').matches).toEqual(rows);
    expect(resolvePickingScan(rows, 'RESI-1').matches).toEqual(rows);
    expect(resolvePickingScan(rows, 'ORDER-1', 'RESI-1').matches).toEqual(rows);
  });

  it('rejects mismatched pairs and ambiguous orders across stores', () => {
    expect(resolvePickingScan([row], 'ORDER-1', 'OTHER').error).toBeTruthy();
    const rows = [row, { ...row, namaToko: 'Toko B', noResi: 'RESI-2' }];
    expect(resolvePickingScan(rows, 'ORDER-1').error).toBeTruthy();
    expect(resolvePickingScan(rows, 'ORDER-1', 'RESI-1').matches).toEqual([row]);
  });

  it('rejects cancelled, started, or incomplete orders', () => {
    for (const change of [{ statusPesanan: 'Batal' }, { statusProses: 'Dipicking' }, { sku: '' }, { kuantity: 0 }, { kurir: '' }, { namaToko: '' }]) {
      expect(resolvePickingScan([{ ...row, ...change }], 'ORDER-1').error).toBeTruthy();
    }
  });
});
