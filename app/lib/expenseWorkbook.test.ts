import { describe, expect, it } from 'vitest';
import { read, write } from 'xlsx';
import { buildBiayaWorkbook, buildOpexWorkbook } from './expenseWorkbook';

describe('expense Excel workbooks', () => {
  it('includes built-in and custom OPEX classifications, even for empty categories', () => {
    const book = buildOpexWorkbook([
      { tanggal: '2026-12-26', kategori: 'Packing', subKategori: 'Custom', namaItem: 'Bungkus', supplierNama: 'Toko', qty: 2, satuan: 'pcs', hargaSatuan: 500, total: 1000 },
    ], ['Packing', 'ATK'], { Packing: ['Kardus'] });
    const result = read(write(book, { type: 'buffer', bookType: 'xlsx' }), { type: 'buffer' });
    expect(result.SheetNames).toEqual(['Semua Transaksi', 'Daftar Kategori', 'Packing', 'ATK']);
    expect(result.Sheets['Daftar Kategori'].B2.v).toBe('Kardus');
    expect(result.Sheets['Daftar Kategori'].B3.v).toBe('Custom');
    expect(result.Sheets.ATK['!ref']).toBe('A1:I1');
    expect(result.Sheets.Packing.I2).toMatchObject({ t: 'n', v: 1000 });
  });

  it('uses distinct Excel-safe names and preserves the biaya payment classification', () => {
    const book = buildBiayaWorkbook([
      { tanggal: '2026-12-26', kategori: 'Ongkir:Toko', deskripsi: 'Tagihan', jumlah: 2000, nonTunai: true },
    ], ['Ongkir/Toko', 'semua transaksi', 'A'.repeat(40)]);
    expect(book.SheetNames).toEqual(['Semua Transaksi', 'Daftar Kategori', 'Ongkir-Toko', 'semua transaksi (2)', 'A'.repeat(31), 'Ongkir-Toko (2)']);
    expect(book.Sheets['Ongkir-Toko (2)'].E2.v).toBe('Non-tunai (akrual)');
    expect(book.Sheets['Semua Transaksi'].D2).toMatchObject({ t: 'n', v: 2000 });
  });
});
