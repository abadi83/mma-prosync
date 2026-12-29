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
    const h = mapHeader(['SKU', 'Kode Produk', 'Harga']);
    // Alias 'sku' didahulukan -> kolom 0.
    expect(h.skuMp).toBe(0);
    expect(h.hargaReal).toBe(2);
    // Kolom lain tidak boleh menunjuk indeks yang sama dengan skuMp.
    Object.entries(h).forEach(([field, idx]) => {
      if (field !== 'skuMp') expect(idx).not.toBe(0);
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
    expect(r.error).toContain('header');
    expect(r.items).toHaveLength(0);
  });

  it('melaporkan error bila kolom harga tidak ditemukan', () => {
    const r = parseProductRows([['SKU', 'Nama'], ['X', 'Y']]);
    expect(r.error).toContain('header');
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
  it.each(['tidak aktif', 'nonaktif', '0', 'draft', 'arsip'])('%s -> false', (v) => {
    expect(isTrueStatus(v)).toBe(false);
  });
  it('sel kosong -> true (tidak ada info status = anggap tayang)', () => {
    expect(isTrueStatus('')).toBe(true);
  });
});

describe('BARU: prioritas kolom SKU vs Kode Produk', () => {
  // Kasus nyata file Shopee MMA: kolom A = ID Shopee, kolom F = SKU internal.
  const HEADER_SHOPEE = ['Kode Produk', 'Nama Produk', 'Kode Variasi', 'Nama Variasi', 'SKU Induk', 'SKU', 'Harga', 'GTIN'];

  it('mengambil kolom "SKU", bukan "Kode Produk"', () => {
    const h = mapHeader(HEADER_SHOPEE);
    expect(h.skuMp).toBe(5);      // kolom F = SKU
    expect(h.skuIndukMp).toBe(4); // kolom E = SKU Induk
  });

  it('membaca varian 200973/200972 dan induk 200646', () => {
    const rows = [
      HEADER_SHOPEE,
      ['57369108084', 'kepala cangkul', '376616103562', 'Satu Set Pacul', '200646', '200973', '103333', ''],
      ['57369108084', 'kepala cangkul', '376616103560', 'Kepala Pacul', '', '200646', '84583', ''],
      ['57369108084', 'kepala cangkul', '376616103561', 'Gagang Pacul', '', '200972', '20000', ''],
    ];
    const r = parseProductRows(rows);

    expect(r.items).toHaveLength(3);
    expect(r.items.map((i: any) => i.skuMp)).toEqual(['200973', '200646', '200972']);
    expect(r.items[0].skuIndukMp).toBe('200646'); // 200973 varian dari 200646
    expect(r.items[1].skuIndukMp).toBe('');       // 200646 adalah induk
    expect(r.items[2].skuIndukMp).toBe('');
  });

  it('fallback ke SKU Induk bila kolom SKU kosong', () => {
    const rows = [
      HEADER_SHOPEE,
      ['57812073888', 'Kran Angsa', '326049430970', '', 'MUYA-112', '', '159733', ''],
    ];
    const r = parseProductRows(rows);
    expect(r.items).toHaveLength(1);
    expect(r.items[0].skuMp).toBe('MUYA-112');
    expect(r.dilewati).toBe(0);
  });
});

describe('BARU: auto-deteksi baris header', () => {
  it('melewati baris metadata di atas header', () => {
    const rows = [
      ['sales_info', '35b74571cd927608dc4cc2b998b916cb', '0', '162674472', '{"search_condition":{}}', '', ''],
      ['Kode Produk', 'Nama Produk', 'Kode Variasi', 'Nama Variasi', 'SKU Induk', 'SKU', 'Harga'],
      ['57369108084', 'kepala cangkul', '376616103562', 'Satu Set Pacul', '200646', '200973', '103333'],
    ];
    const r = parseProductRows(rows);
    expect(r.barisHeader).toBe(2); // metadata di baris 1 dilewati
    expect(r.items).toHaveLength(1);
    expect(r.items[0].skuMp).toBe('200973');
    expect(r.items[0].hargaReal).toBe(103333);
  });

  it('header di baris 1 tetap dikenali', () => {
    const rows = [
      ['SKU', 'Harga'],
      ['200973', '103333'],
    ];
    const r = parseProductRows(rows);
    expect(r.barisHeader).toBe(1);
    expect(r.items).toHaveLength(1);
  });

  it('melaporkan error bila header tidak ditemukan', () => {
    const r = parseProductRows([['a', 'b'], ['1', '2']]);
    expect(r.error).toContain('header');
    expect(r.items).toHaveLength(0);
  });
});

describe('BARU: cocokkanSku lewat SKU Induk', () => {
  const masters = [
    { id: 'id-induk', sku: '200646', kodeSupplierVarian: '' },
    { id: 'id-varian', sku: '200973', kodeSupplierVarian: '' },
  ];

  it('cocok langsung bila SKU varian ada di master', () => {
    const r = cocokkanSku([{ skuMp: '200973', skuIndukMp: '200646', hargaReal: 103333 }], masters);
    expect(r.cocok[0]).toMatchObject({ skuId: 'id-varian', via: 'sku' });
  });

  it('jatuh ke SKU Induk bila SKU varian tidak ada di master', () => {
    const r = cocokkanSku([{ skuMp: '999999', skuIndukMp: '200646', hargaReal: 50000 }], masters);
    expect(r.cocok).toHaveLength(1);
    expect(r.cocok[0]).toMatchObject({ skuId: 'id-induk', skuMaster: '200646', via: 'sku-induk' });
  });

  it('tidak cocok bila SKU maupun induk tidak ada', () => {
    const r = cocokkanSku([{ skuMp: '888', skuIndukMp: '777', hargaReal: 1000 }], masters);
    expect(r.tidakCocok).toHaveLength(1);
  });

describe('BUGFIX: format file TikTok Shop (underscore & kolom jebakan)', () => {
  // Header asli TikTok: product_id, category, product_name, product_status,
  // sku_action, sku_id, variation_name, variation_value, ..., price, ..., quantity,
  // seller_sku, ...
  const HEADER_TIKTOK = [
    'product_id', 'category', 'product_name', 'product_status', 'sku_action',
    'sku_id', 'variation_name', 'variation_value', 'product_description', 'brand',
    'price', 'pre_order_time', 'quantity', 'seller_sku', 'minimum_order_quantity',
  ];

  it('mengambil seller_sku, BUKAN sku_action atau sku_id', () => {
    const h = mapHeader(HEADER_TIKTOK);
    expect(h.skuMp).toBe(13);        // seller_sku
    expect(h.namaMp).toBe(2);        // product_name (underscore)
    expect(h.hargaReal).toBe(10);    // price
    expect(h.stok).toBe(12);         // quantity
    expect(h.status).toBe(3);        // product_status
  });

  it('sku_action tidak pernah dipakai sebagai SKU', () => {
    const h = mapHeader(['sku_action', 'seller_sku', 'price']);
    expect(h.skuMp).toBe(1);
  });

  it('membaca baris TikTok dengan benar', () => {
    const rows = [
      HEADER_TIKTOK,
      ['1731144531243337589', 'Aksesori Koper (601449)', 'GEMBOK NOMOR 40mm', 'Aktif(1)', 'Ubah(1)',
       '1731144531243403125', 'Specification', 'Default', '<p>Gembok</p>', '',
       '31389', '', '100', '200812', '1'],
      ['1731144531243337590', 'Aksesori Koper (601449)', 'GEMBOK KOPER 50mm', 'Nonaktif(0)', 'Ubah(1)',
       '1731144531243403126', 'Specification', 'Default', '<p>Gembok</p>', '',
       '11792', '', '0', 'AP-1-B', '1'],
    ];
    const r = parseProductRows(rows);

    expect(r.items).toHaveLength(2);
    expect(r.items[0]).toMatchObject({
      skuMp: '200812', namaMp: 'GEMBOK NOMOR 40mm', hargaReal: 31389, stok: 100, tayang: true,
    });
    expect(r.items[1]).toMatchObject({ skuMp: 'AP-1-B', hargaReal: 11792, tayang: false });
  });
});

describe('BUGFIX: status TikTok "Aktif(1)" / "Nonaktif(0)"', () => {
  it.each([
    ['Aktif(1)', true],
    ['Nonaktif(0)', false],
    ['Aktif', true],
    ['Tidak Aktif', false],
    ['aktif (1)', true],
    ['', true],
  ])('%s -> %s', (input, expected) => {
    expect(isTrueStatus(input)).toBe(expected);
  });
});

describe('BUGFIX: normalisasi header underscore', () => {
  it('product_name dikenali seperti product name', () => {
    expect(mapHeader(['product_name', 'price']).namaMp).toBe(0);
    expect(mapHeader(['product name', 'price']).namaMp).toBe(0);
  });

  it('seller_sku dikenali seperti seller sku', () => {
    expect(mapHeader(['seller_sku', 'price']).skuMp).toBe(0);
  });
});

});
