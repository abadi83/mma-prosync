import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  susunSkuBundling, parseKodeBundling, adalahSkuBundling, komponenBundlingSaja,
  hitungHppBundling, hashBundling, validasiKodeBundling, PREFIX_BUNDLING,
} = require('./skuBundling');

describe('susunSkuBundling — kode otomatis', () => {
  it('menambah prefix BNDL- dan menggabung dengan +', () => {
    expect(susunSkuBundling(['DYT-003', 'MUYA-049', 'AO-4-B'])).toBe('BNDL-DYT-003+MUYA-049+AO-4-B');
  });
  it('membuang kode kosong', () => {
    expect(susunSkuBundling(['A', '', '  ', 'B'])).toBe('BNDL-A+B');
  });
  it('kosong bila tidak ada komponen', () => {
    expect(susunSkuBundling([])).toBe('');
    expect(susunSkuBundling(null)).toBe('');
  });
});

describe('parseKodeBundling', () => {
  it('membuang prefix dan memecah +', () => {
    expect(parseKodeBundling('BNDL-DYT-003+MUYA-049+AO-4-B')).toEqual(['DYT-003', 'MUYA-049', 'AO-4-B']);
  });
  it('case-insensitive prefix', () => {
    expect(parseKodeBundling('bndl-A+B')).toEqual(['A', 'B']);
  });
  it('tanpa prefix tetap dipecah', () => {
    expect(parseKodeBundling('A+B')).toEqual(['A', 'B']);
  });
});

describe('adalahSkuBundling', () => {
  it('true bila diawali BNDL-', () => {
    expect(adalahSkuBundling('BNDL-A+B')).toBe(true);
    expect(adalahSkuBundling('bndl-a')).toBe(true);
  });
  it('false untuk SKU biasa', () => {
    expect(adalahSkuBundling('A+B')).toBe(false);
    expect(adalahSkuBundling('LM-WASTAFEL')).toBe(false);
  });
});

describe('komponenBundlingSaja — hanya komponen tipe sku', () => {
  it('menyaring komponen non-sku', () => {
    const r = komponenBundlingSaja([
      { tipe: 'sku', komponenSkuId: 'a', nama: 'A', qty: 1, hargaSatuan: 100 },
      { tipe: 'packaging', namaBebas: 'Kardus', qty: 1, hargaSatuan: 50 },
      { tipe: 'jasa', namaBebas: 'Rakit', qty: 1, hargaSatuan: 25 },
    ]);
    expect(r).toHaveLength(1);
    expect(r[0].nama).toBe('A');
  });
});

describe('hitungHppBundling', () => {
  it('menjumlahkan HPP komponen SKU saja', () => {
    const r = hitungHppBundling([
      { tipe: 'sku', komponenSkuId: 'a', nama: 'A', qty: 1, hargaSatuan: 50000 },
      { tipe: 'sku', komponenSkuId: 'b', nama: 'B', qty: 2, hargaSatuan: 30000 },
      { tipe: 'packaging', namaBebas: 'Kardus', qty: 1, hargaSatuan: 5000 }, // diabaikan
    ]);
    expect(r.totalHpp).toBe(50000 + 60000);
    expect(r.jumlahSku).toBe(2);
  });
  it('kosong -> tidak valid', () => {
    const r = hitungHppBundling([]);
    expect(r.totalHpp).toBe(0);
    expect(r.valid).toBe(false);
  });
});

describe('hashBundling', () => {
  const dasar = [
    { tipe: 'sku', komponenSkuId: 'a', nama: 'A', qty: 1, hargaSatuan: 50000 },
    { tipe: 'sku', komponenSkuId: 'b', nama: 'B', qty: 1, hargaSatuan: 30000 },
  ];
  it('sama untuk komponen identik', () => {
    expect(hashBundling(dasar)).toBe(hashBundling([...dasar]));
  });
  it('perubahan harga mengubah hash', () => {
    expect(hashBundling([dasar[0], { ...dasar[1], hargaSatuan: 40000 }])).not.toBe(hashBundling(dasar));
  });
});

describe('validasiKodeBundling', () => {
  it('valid untuk kode BNDL- 2+ komponen yang belum dipakai', () => {
    const r = validasiKodeBundling('BNDL-A+B', () => false);
    expect(r.valid).toBe(true);
  });
  it('menolak tanpa prefix', () => {
    const r = validasiKodeBundling('A+B', () => false);
    expect(r.alasan).toContain("Kode harus diawali 'BNDL-'.");
  });
  it('menolak kurang dari 2 komponen', () => {
    const r = validasiKodeBundling('BNDL-A', () => false);
    expect(r.alasan).toContain('Bundling butuh minimal 2 SKU komponen.');
  });
  it('menolak kode yang sudah dipakai', () => {
    const r = validasiKodeBundling('BNDL-A+B', (c: string) => c === 'BNDL-A+B');
    expect(r.alasan).toContain('Kode "BNDL-A+B" sudah dipakai SKU lain.');
  });
});
