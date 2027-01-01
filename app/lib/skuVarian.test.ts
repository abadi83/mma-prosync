import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  parseKomponenSku, susunSkuVarian, adalahSkuVarian, normalisasiKomponenVarian,
  hitungHppVarian, hashKomponenVarian, rekomendasiHargaVarian,
  rekomendasiSemuaTokoVarian, formatSelisih,
} = require('./skuVarian');

describe('parseKomponenSku — pecah SKU Varian', () => {
  it('memecah SKU gabungan menjadi komponen', () => {
    expect(parseKomponenSku('DYT-003+MUYA-049+AO-4-B')).toEqual(['DYT-003', 'MUYA-049', 'AO-4-B']);
  });

  it('kode tanpa "+" menjadi satu elemen', () => {
    expect(parseKomponenSku('LM-WASTAFEL')).toEqual(['LM-WASTAFEL']);
  });

  it('membuang spasi di tiap komponen', () => {
    expect(parseKomponenSku(' A + B + C ')).toEqual(['A', 'B', 'C']);
  });

  it('input kosong/null -> array kosong', () => {
    expect(parseKomponenSku('')).toEqual([]);
    expect(parseKomponenSku(null)).toEqual([]);
  });
});

describe('susunSkuVarian — gabung komponen jadi SKU', () => {
  it('menggabung dengan "+" dan mempertahankan urutan', () => {
    expect(susunSkuVarian(['DYT-003', 'MUYA-049', 'AO-4-B'])).toBe('DYT-003+MUYA-049+AO-4-B');
  });

  it('membuang kode kosong', () => {
    expect(susunSkuVarian(['A', '', '  ', 'B'])).toBe('A+B');
  });

  it('bukan array -> string kosong', () => {
    expect(susunSkuVarian(null)).toBe('');
  });
});

describe('adalahSkuVarian', () => {
  it('true bila ada lebih dari satu komponen', () => {
    expect(adalahSkuVarian('A+B')).toBe(true);
  });
  it('false untuk SKU biasa', () => {
    expect(adalahSkuVarian('LM-WASTAFEL')).toBe(false);
    expect(adalahSkuVarian('')).toBe(false);
  });

describe('normalisasiKomponenVarian', () => {
  it('memetakan tipe sku ke bahan_master, grup tetap sku', () => {
    const n = normalisasiKomponenVarian({ tipe: 'sku', komponenSkuId: 'id-1', qty: 1, hargaSatuan: 10000 });
    expect(n.tipe).toBe('bahan_master');
    expect(n.grup).toBe('sku');
    expect(n.subtotal).toBe(10000);
  });

  it('packaging dipetakan ke bahan_manual dengan grup packaging', () => {
    const n = normalisasiKomponenVarian({ tipe: 'packaging', namaBebas: 'Kardus', qty: 1, hargaSatuan: 3000 });
    expect(n.grup).toBe('packaging');
    expect(n.tipe).toBe('bahan_manual');
    expect(n.subtotal).toBe(3000);
  });

  it('jasa qty selalu 1', () => {
    const n = normalisasiKomponenVarian({ tipe: 'jasa', namaBebas: 'Rakit', qty: 5, hargaSatuan: 20000 });
    expect(n.qty).toBe(1);
    expect(n.subtotal).toBe(20000);
  });

  it('menerima snake_case', () => {
    const n = normalisasiKomponenVarian({ tipe: 'bahan_manual', nama_bebas: 'Lem', qty: 2, harga_satuan: 5000 });
    expect(n.subtotal).toBe(10000);
  });
});

describe('hitungHppVarian — total HPP + grup', () => {
  const komponen = [
    { tipe: 'sku', komponenSkuId: 'dyt', qty: 1, hargaSatuan: 50000 },
    { tipe: 'sku', komponenSkuId: 'muya', qty: 1, hargaSatuan: 30000 },
    { tipe: 'sku', komponenSkuId: 'ao', qty: 1, hargaSatuan: 20000 },
    { tipe: 'packaging', namaBebas: 'Kardus', qty: 1, hargaSatuan: 5000 },
    { tipe: 'packaging', namaBebas: 'Lakban', qty: 1, hargaSatuan: 2000 },
    { tipe: 'packaging', namaBebas: 'Bubble Wrap', qty: 1, hargaSatuan: 3000 },
    { tipe: 'bahan_manual', namaBebas: 'Bahan Lain', qty: 1, hargaSatuan: 4000 },
    { tipe: 'jasa', namaBebas: 'Rakit', qty: 1, hargaSatuan: 10000 },
  ];

  it('menjumlahkan semua grup', () => {
    const r = hitungHppVarian(komponen);
    expect(r.subtotalSku).toBe(100000);
    expect(r.subtotalPackaging).toBe(10000);
    expect(r.subtotalManual).toBe(4000);
    expect(r.subtotalJasa).toBe(10000);
    expect(r.totalHpp).toBe(124000);
    expect(r.jumlahSku).toBe(3);
    expect(r.jumlahPackaging).toBe(3);
    expect(r.valid).toBe(true);
  });

  it('qty > 1 ikut dikalikan', () => {
    const r = hitungHppVarian([{ tipe: 'sku', komponenSkuId: 'x', qty: 3, hargaSatuan: 10000 }]);
    expect(r.totalHpp).toBe(30000);
  });

  it('daftar kosong -> tidak valid', () => {
    const r = hitungHppVarian([]);
    expect(r.totalHpp).toBe(0);
    expect(r.valid).toBe(false);
    expect(r.alasan).toContain('Belum ada komponen SKU penyusun.');
  });

  it('semua harga 0 -> tidak valid', () => {
    const r = hitungHppVarian([{ tipe: 'sku', komponenSkuId: 'x', qty: 1, hargaSatuan: 0 }]);
    expect(r.valid).toBe(false);
  });
});

describe('hashKomponenVarian — deteksi perubahan', () => {
  const dasar = [
    { tipe: 'sku', komponenSkuId: 'a', qty: 1, hargaSatuan: 50000 },
    { tipe: 'packaging', namaBebas: 'Kardus', qty: 1, hargaSatuan: 3000 },
  ];
  it('sama untuk komponen identik', () => {
    expect(hashKomponenVarian(dasar)).toBe(hashKomponenVarian([...dasar]));
  });
  it('urutan tidak mengubah hash', () => {
    expect(hashKomponenVarian(dasar)).toBe(hashKomponenVarian([...dasar].reverse()));
  });
  it('perubahan harga mengubah hash', () => {
    const berubah = [dasar[0], { ...dasar[1], hargaSatuan: 4000 }];
    expect(hashKomponenVarian(berubah)).not.toBe(hashKomponenVarian(dasar));
  });
  it('pindah grup (packaging<->manual) mengubah hash', () => {
    const manual = [dasar[0], { ...dasar[1], tipe: 'bahan_manual' }];
    expect(hashKomponenVarian(manual)).not.toBe(hashKomponenVarian(dasar));
  });
});

});


describe('rekomendasiHargaVarian — harga baru + perbandingan lama vs baru', () => {
  const setelan = {
    feePersen: 20, feeLain: 0, feeNominal: 1250,
    pajakPersen: 1, operasionalPersen: 0, targetMargin: 30,
  };

  it('menghasilkan harga baru yang marginnya mendekati target', () => {
    const r = rekomendasiHargaVarian(124000, setelan, 200000);
    expect(r.valid).toBe(true);
    expect(r.hargaJual).toBeGreaterThan(0);
    expect(r.marginBersihBaru).toBeCloseTo(30, 0);
  });

  it('menandai NAIK bila harga baru lebih tinggi dari lama', () => {
    const r = rekomendasiHargaVarian(124000, setelan, 100000);
    expect(r.hargaJual!).toBeGreaterThan(100000);
    expect(r.arah).toBe('naik');
    expect(r.selisihRp!).toBeGreaterThan(0);
  });

  it('menandai TURUN bila harga baru lebih rendah dari lama', () => {
    const r = rekomendasiHargaVarian(124000, setelan, 500000);
    expect(r.hargaJual!).toBeLessThan(500000);
    expect(r.arah).toBe('turun');
    expect(r.selisihRp!).toBeLessThan(0);
  });

  it('lama 0 -> perbandingan tidak tersedia (null)', () => {
    const r = rekomendasiHargaVarian(124000, setelan, 0);
    expect(r.hargaLama).toBeNull();
    expect(r.selisihRp).toBeNull();
    expect(r.arah).toBe('tidak-berubah');
  });

  it('HPP 0 -> harga tidak valid', () => {
    const r = rekomendasiHargaVarian(0, setelan, 200000);
    expect(r.valid).toBe(false);
    expect(r.hargaJual).toBeNull();
  });

  it('laba bersih pada harga baru lebih besar dari laba pada harga lama bila naik', () => {
    const r = rekomendasiHargaVarian(124000, setelan, 100000);
    expect(r.labaBersihBaru!).toBeGreaterThan(r.labaLama!);
  });
});

describe('rekomendasiSemuaTokoVarian', () => {
  const daftarToko = [
    { id: 't1', nama: 'Toko Shopee', marketplace: 'Shopee', persenFee: 20, feeNominal: 1250, targetMargin: 30 },
    { id: 't2', nama: 'Toko TikTok', marketplace: 'TikTok', persenFee: 10, feeNominal: 0, targetMargin: 25 },
  ];

  it('mengembalikan satu baris per toko', () => {
    const r = rekomendasiSemuaTokoVarian(124000, daftarToko, 200000);
    expect(r).toHaveLength(2);
    expect(r[0].tokoNama).toBe('Toko Shopee');
    expect(r[1].marketplace).toBe('TikTok');
  });

  it('fee lebih tinggi menghasilkan harga lebih tinggi', () => {
    const r = rekomendasiSemuaTokoVarian(124000, daftarToko, 200000);
    expect(r[0].hargaJual!).toBeGreaterThan(r[1].hargaJual!);
  });

  it('daftar kosong -> array kosong', () => {
    expect(rekomendasiSemuaTokoVarian(124000, null, 200000)).toEqual([]);
  });
});

describe('formatSelisih — teks perbandingan', () => {
  it('naik -> ▲', () => {
    const r = formatSelisih(12000, 8.3);
    expect(r.arah).toBe('naik');
    expect(r.text).toContain('▲ naik');
    expect(r.text).toContain('12.000');
  });

  it('turun -> ▼', () => {
    const r = formatSelisih(-8000, -4);
    expect(r.arah).toBe('turun');
    expect(r.text).toContain('▼ turun');
  });

  it('nol -> tetap', () => {
    const r = formatSelisih(0, 0);
    expect(r.arah).toBe('tidak-berubah');
    expect(r.text).toBe('— tetap');
  });

  it('null -> tetap', () => {
    expect(formatSelisih(null, null).text).toBe('— tetap');
  });
});
