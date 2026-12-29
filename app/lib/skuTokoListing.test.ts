import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { hitungListing, ringkasListing, rupiah } = require('./skuTokoListing');

describe('hitungListing — fee & laba per SKU per toko', () => {
  it('menghitung fee persen + biaya tetap dan laba terhadap HPP', () => {
    const r = hitungListing({ hargaReal: 100000, feePersen: 10, feeNominal: 2000, hpp: 60000 });
    // 100.000 - (10% = 10.000) - 2.000 = 88.000 diterima; laba = 88.000 - 60.000 = 28.000
    expect(r.diterima).toBe(88000);
    expect(r.feeNominal).toBe(12000);
    expect(r.laba).toBe(28000);
    expect(r.marginPersen).toBeCloseTo((28000 / 88000) * 100, 5);
    expect(r.markupPersen).toBeCloseTo((28000 / 60000) * 100, 5);
    expect(r.valid).toBe(true);
  });

  it('memotong diskon sebelum menghitung fee', () => {
    const r = hitungListing({ hargaReal: 100000, diskon: 20000, feePersen: 10, hpp: 50000 });
    // setelah diskon 80.000; fee 10% = 8.000; diterima 72.000; laba 22.000
    expect(r.hargaSetelahDiskon).toBe(80000);
    expect(r.diterima).toBe(72000);
    expect(r.laba).toBe(22000);
  });

  it('menggabungkan fee marketplace dan biaya lain', () => {
    const r = hitungListing({ hargaReal: 100000, feePersen: 8, feeLain: 2, hpp: 50000 });
    expect(r.feePersen).toBe(10);
    expect(r.diterima).toBe(90000);
  });

  it('laba null bila HPP belum diisi, tapi fee tetap dihitung', () => {
    const r = hitungListing({ hargaReal: 100000, feePersen: 10 });
    expect(r.laba).toBeNull();
    expect(r.marginPersen).toBeNull();
    expect(r.markupPersen).toBeNull();
    expect(r.diterima).toBe(90000);
    expect(r.valid).toBe(true);
  });

  it('menandai tidak valid bila harga real kosong, tanpa crash', () => {
    const r = hitungListing({ hargaReal: 0, feePersen: 10, hpp: 1000 });
    expect(r.valid).toBe(false);
    expect(r.alasan).toContain('Harga real belum diisi.');
    expect(r.laba).toBeNull();
  });

  it('menolak diskon melebihi harga real', () => {
    const r = hitungListing({ hargaReal: 50000, diskon: 60000, feePersen: 5 });
    expect(r.valid).toBe(false);
    expect(r.alasan).toContain('Diskon melebihi harga real.');
    expect(r.hargaSetelahDiskon).toBe(0); // tidak negatif
  });

  it('menolak fee persen 100 atau lebih', () => {
    expect(hitungListing({ hargaReal: 1000, feePersen: 100 }).valid).toBe(false);
    expect(hitungListing({ hargaReal: 1000, feePersen: 99.9 }).valid).toBe(true);
  });

  it('menganggap nilai tidak dikenal sebagai 0 (aman untuk data parsial)', () => {
    const r = hitungListing({ hargaReal: '100000', feePersen: undefined, hpp: null });
    expect(r.diterima).toBe(100000);
    expect(r.feeNominal).toBe(0);
    expect(r.laba).toBeNull();
  });
});

describe('ringkasListing', () => {
  it('menjumlahkan laba hanya dari listing yang punya HPP', () => {
    const s = ringkasListing([
      { laba: 10000 },
      { laba: 5000 },
      { laba: null },
    ]);
    expect(s.jumlah).toBe(3);
    expect(s.jumlahAdaHpp).toBe(2);
    expect(s.jumlahTanpaHpp).toBe(1);
    expect(s.totalLaba).toBe(15000);
    expect(s.labaRataRata).toBe(7500);
  });

  it('aman untuk daftar kosong / bukan array', () => {
    expect(ringkasListing([])).toEqual({
      jumlah: 0, jumlahAdaHpp: 0, jumlahTanpaHpp: 0, totalLaba: 0, labaRataRata: null,
    });
    expect(ringkasListing(undefined).jumlah).toBe(0);
  });
});

describe('rupiah', () => {
  it('memformat angka menjadi rupiah tanpa desimal', () => {
    expect(rupiah(175000)).toContain('175.000');
    expect(rupiah(null)).toBe('-');
    expect(rupiah(NaN)).toBe('-');
  });

describe('hitungListing — harga usulan per marketplace', () => {
  it('menghitung harga usulan agar target margin tercapai', () => {
    // HPP 100.000, fee 10%, biaya tetap 2.000, target margin 20%
    // harga = (100.000 + 2.000) / (1 - 0.10 - 0.20) = 102.000 / 0.70 = 145.714.28 -> ceil
    const r = hitungListing({ hargaReal: 150000, feePersen: 10, feeNominal: 2000, hpp: 100000, targetMargin: 20 });
    expect(r.hargaUsulan).toBe(145715);
    expect(r.selisih).toBe(150000 - 145715);
    expect(r.adaHarga).toBe(true);
  });

  it('menandai harga kurang bila harga real di bawah usulan', () => {
    const r = hitungListing({ hargaReal: 130000, feePersen: 10, feeNominal: 2000, hpp: 100000, targetMargin: 20 });
    expect(r.hargaUsulan).toBe(145715);
    expect(r.selisih).toBe(130000 - 145715);
    expect(r.adaHarga).toBe(false);
  });

  it('tidak menghitung usulan bila HPP kosong', () => {
    const r = hitungListing({ hargaReal: 150000, feePersen: 10, targetMargin: 20 });
    expect(r.hargaUsulan).toBeNull();
    expect(r.selisih).toBeNull();
    expect(r.adaHarga).toBe(false);
  });

  it('tidak menghitung usulan bila target margin 0', () => {
    const r = hitungListing({ hargaReal: 150000, feePersen: 10, hpp: 100000, targetMargin: 0 });
    expect(r.hargaUsulan).toBeNull();
  });

  it('menolak fee + target margin >= 100%', () => {
    const r = hitungListing({ hargaReal: 150000, feePersen: 85, hpp: 100000, targetMargin: 20 });
    expect(r.hargaUsulan).toBeNull();
    expect(r.alasan).toContain('Fee + target margin tidak boleh 100% atau lebih.');
  });

  it('usulan naik saat fee marketplace lebih besar', () => {
    const murah = hitungListing({ hargaReal: 1, feePersen: 5, hpp: 100000, targetMargin: 20 });
    const mahal = hitungListing({ hargaReal: 1, feePersen: 15, hpp: 100000, targetMargin: 20 });
    expect(mahal.hargaUsulan).toBeGreaterThan(murah.hargaUsulan);
  });

  it('membulatkan usulan ke atas dan hasilnya bilangan bulat', () => {
    const r = hitungListing({ hargaReal: 1, feePersen: 0, hpp: 100000, targetMargin: 33 });
    expect(r.hargaUsulan).toBe(149254);
    expect(Number.isInteger(r.hargaUsulan)).toBe(true);
  });
});

});
