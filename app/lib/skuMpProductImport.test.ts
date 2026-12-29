import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { parseProductRows, cocokkanSku, mapHeader, toNumber, isTrueStatus } = require('./skuMpProductImport');

describe('toNumber — parsing harga format Indonesia', () => {
  it.each([
    ['Rp 175.000', 175000],
    ['20.000', 20000],
    ['1,5jt', 1500000],
    ['2 jt', 2000000],
    ['175.000,50', 175000.5],
    ['1,234,567', 1234567],
    ['175.5', 175.5],
    ['50000', 50000],
    ['', 0],
    [0, 0],
    [75000, 75000],
  ])('%s -> %i', (input, expected) => {
    expect(toNumber(input)).toBe(expected);
  });

  it('tidak menganggap titik ribuan sebagai desimal', () => {
    expect(toNumber('175.000')).toBe(175000);
    expect(toNumber('1.234.567')).toBe(1234567);
  });
});

describe('mapHeader', () => {
  it('mengenali header Indonesia & Inggris', () => {
    const h = mapHeader(['Kode Produk', 'Nama Produk', 'Harga Jual', 'Stok']);
    expect(h.skuMp).toBe(0);
    expect(h.namaMp).toBe(1);
    expect(h.hargaReal).toBe(2);
    expect(h.stok).toBe(3);
  });

  it('mengenali header dengan satuan dalam tanda kurung', () => {
    const h = mapHeader(['SKU', 'Harga Jual (Rp)', 'Stok Tersedia']);
    expect(h.skuMp).toBe(0);
    expect(h.hargaReal).toBe(1);
    expect(h.stok).toBe(2);
  });

  it('tidak memakai kolom yang sama dua kali', () => {
    const h = mapHeader(['SKU', 'SKU Marketplace', 'Harga']);
    // Alias paling spesifik ("sku marketplace") dipakai lebih dulu -> indeks 1.
    expect(h.skuMp).toBe(1);
    expect(h.hargaReal).toBe(2);
    // Kolom lain tidak boleh menunjuk indeks yang sama dengan skuMp.
    Object.entries(h).forEach(([field, idx]) => {
      if (field !== 'skuMp') expect(idx).not.toBe(1);
    });
  });
});

const HEADER = ['SKU', 'Nama Produk', 'Harga', 'Stok', 'Status'];

describe('parseProductRows', () => {
  it('mengubah baris menjadi kandidat listing', () => {
    const rows = [
      HEADER,
      ['ABC-1', 'Kaos Hitam', 'Rp 175.000', '10', 'Aktif'],
      ['ABC-2', 'Kaos Putih', '150000', '5', 'Tidak Aktif'],
    ];
    const r = parseProductRows(rows, { feePersen: 8, feeNominal: 2000 });

    expect(r.items).toHaveLength(2);
    expect(r.items[0]).toMatchObject({
      skuMp: 'ABC-1', namaMp: 'Kaos Hitam', hargaReal: 175000, stok: 10, tayang: true,
      feePersen: 8, feeNominal: 2000, baris: 2,
    });
    expect(r.items[1]).toMatchObject({ skuMp: 'ABC-2', hargaReal: 150000, tayang: false });
  });

  it('melewati baris tanpa SKU atau tanpa harga', () => {
    const rows = [HEADER, ['', 'Tanpa SKU', '1000'], ['X', 'Tanpa Harga', ''], ['Y', 'Valid', '50000']];
    const r = parseProductRows(rows);
    expect(r.items).toHaveLength(1);
    expect(r.items[0].skuMp).toBe('Y');
    expect(r.dilewati).toBe(2);
  });

  it('membuang SKU ganda dalam satu file', () => {
    const rows = [HEADER, ['A', 'Satu', '10000'], ['a', 'Duplikat', '20000']];
    const r = parseProductRows(rows);
    expect(r.items).toHaveLength(1);
    expect(r.dilewati).toBe(1);
  });

  it('tayang default true bila kolom status tidak ada', () => {
    const r = parseProductRows([['SKU', 'Harga'], ['A', '10000']]);
    expect(r.items[0].tayang).toBe(true);
  });

  it('melaporkan error bila kolom SKU tidak ditemukan', () => {
    const r = parseProductRows([['Nama', 'Harga'], ['X', '1000']]);
    expect(r.error).toBe('Kolom SKU tidak ditemukan.');
    expect(r.items).toHaveLength(0);
  });

  it('melaporkan error bila kolom harga tidak ditemukan', () => {
    const r = parseProductRows([['SKU', 'Nama'], ['X', 'Y']]);
    expect(r.error).toBe('Kolom harga tidak ditemukan.');
  });

  it('aman untuk input kosong / bukan array', () => {
    expect(parseProductRows([]).items).toHaveLength(0);
    expect(parseProductRows(null).items).toHaveLength(0);
    expect(parseProductRows([HEADER]).items).toHaveLength(0);
  });
});

describe('cocokkanSku', () => {
  const masters = [
    { id: 'id-1', sku: 'ABC-1', kodeSupplierVarian: 'SUP-001' },
    { id: 'id-2', sku: 'XYZ-9', kodeSupplierVarian: '' },
  ];

  it('mencocokkan SKU persis (case-insensitive)', () => {
    const items = [{ skuMp: 'abc-1', hargaReal: 1000 }, { skuMp: 'XYZ-9', hargaReal: 2000 }];
    const r = cocokkanSku(items, masters);
    expect(r.cocok).toHaveLength(2);
    expect(r.cocok[0]).toMatchObject({ skuId: 'id-1', skuMaster: 'ABC-1', via: 'sku' });
    expect(r.tidakCocok).toHaveLength(0);
  });

  it('jatuh ke kode supplier varian bila SKU tidak cocok', () => {
    const r = cocokkanSku([{ skuMp: 'SUP-001', hargaReal: 1000 }], masters);
    expect(r.cocok[0]).toMatchObject({ skuId: 'id-1', via: 'kode-varian' });
  });

  it('memisahkan yang tidak cocok', () => {
    const r = cocokkanSku([{ skuMp: 'TIDAK-ADA', hargaReal: 500 }], masters);
    expect(r.cocok).toHaveLength(0);
    expect(r.tidakCocok).toHaveLength(1);
    expect(r.tidakCocok[0].skuMp).toBe('TIDAK-ADA');
  });

  it('aman untuk daftar kosong', () => {
    expect(cocokkanSku([], masters).cocok).toHaveLength(0);
    expect(cocokkanSku([{ skuMp: 'A' }], []).tidakCocok).toHaveLength(1);
  });
});

describe('isTrueStatus', () => {
  it.each(['aktif', 'Aktif', 'live', 'ACTIVE', '1', 'ya', 'yes', 'publish'])('%s -> true', (v) => {
    expect(isTrueStatus(v)).toBe(true);
  });
  it.each(['tidak aktif', 'nonaktif', '0', '', 'draft', 'arsip'])('%s -> false', (v) => {
    expect(isTrueStatus(v)).toBe(false);
  });
});
