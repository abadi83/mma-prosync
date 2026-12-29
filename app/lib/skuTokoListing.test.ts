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
    expect(r.alasan.some((a: string) => a.includes('tidak boleh 100%'))).toBe(true);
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


describe('hitungListing — pajak menaikkan HPP efektif', () => {
  it('tanpa pajak, HPP efektif = HPP', () => {
    const r = hitungListing({ hargaReal: 150000, feePersen: 10, hpp: 100000 });
    expect(r.hppEfektif).toBe(100000);
    expect(r.pajakPersen).toBe(0);
    expect(r.laba).toBe(35000); // 150.000 - 15.000 - 100.000
  });

  it('pajak 11% menaikkan HPP efektif dan menurunkan laba', () => {
    const r = hitungListing({ hargaReal: 150000, feePersen: 10, hpp: 100000, pajakPersen: 11 });
    expect(r.hppEfektif).toBe(111000);
    expect(r.pajakPersen).toBe(11);
    expect(r.laba).toBe(24000); // 150.000 - 15.000 - 111.000
    expect(r.laba).toBeLessThan(35000);
  });

  it('harga usulan ikut memakai HPP efektif', () => {
    // (111.000) / (1 - 0.10 - 0.20) = 111.000 / 0.70 = 158.571.4 -> 158.572
    const r = hitungListing({ hargaReal: 150000, feePersen: 10, hpp: 100000, pajakPersen: 11, targetMargin: 20 });
    expect(r.hargaUsulan).toBe(158572);
    expect(r.selisih).toBe(150000 - 158572);
    expect(r.adaHarga).toBe(false);
  });

  it('HPP efektif dibulatkan ke rupiah', () => {
    const r = hitungListing({ hargaReal: 150000, feePersen: 10, hpp: 33333, pajakPersen: 11 });
    expect(Number.isInteger(r.hppEfektif)).toBe(true);
    expect(r.hppEfektif).toBe(Math.round(33333 * 1.11));
  });

  it('markup dihitung terhadap HPP efektif', () => {
    const r = hitungListing({ hargaReal: 150000, feePersen: 10, hpp: 100000, pajakPersen: 11 });
    // laba 24.000 / HPP efektif 111.000 = 21.62%
    expect(r.markupPersen).toBeCloseTo((24000 / 111000) * 100, 5);
  });

  it('menolak pajak 100% atau lebih', () => {
    const r = hitungListing({ hargaReal: 150000, feePersen: 10, hpp: 100000, pajakPersen: 100 });
    expect(r.valid).toBe(false);
    expect(r.alasan).toContain('Pajak harus 0 sampai kurang dari 100.');
  });

  it('pajak tidak berpengaruh bila HPP kosong', () => {
    const r = hitungListing({ hargaReal: 150000, feePersen: 10, pajakPersen: 11 });
    expect(r.laba).toBeNull();
    expect(r.hppEfektif).toBe(0);
  });
});


describe('BARU: fee dipisah — potongan persen vs biaya tetap', () => {
  it('memisahkan potongan persen dan biaya tetap (kasus Rp 2.503)', () => {
    // Potongan 30% dari 4.176 = 1.253 ; + biaya tetap 1.250 = 2.503
    const r = hitungListing({ hargaReal: 4176, feePersen: 30, feeNominal: 1250 });
    expect(r.feePotonganPersen).toBe(1253);
    expect(r.feeTetap).toBe(1250);
    expect(r.feeTotal).toBe(2503);
    expect(r.feeTotal).toBe(r.feePotonganPersen + r.feeTetap);
  });

  it('feeTotal sama dengan feeNominal (kompatibilitas data lama)', () => {
    const r = hitungListing({ hargaReal: 9286, feePersen: 30, feeNominal: 1250 });
    expect(r.feeNominal).toBe(r.feeTotal);
    expect(r.feePotonganPersen).toBe(2786); // 9.286 x 30%
    expect(r.feeTotal).toBe(4036);
  });

  it('biaya tetap saja tanpa persen', () => {
    const r = hitungListing({ hargaReal: 10000, feePersen: 0, feeNominal: 1250 });
    expect(r.feePotonganPersen).toBe(0);
    expect(r.feeTetap).toBe(1250);
    expect(r.feeTotal).toBe(1250);
    expect(r.diterima).toBe(8750);
  });

  it('potongan persen saja tanpa biaya tetap', () => {
    const r = hitungListing({ hargaReal: 10000, feePersen: 10, feeNominal: 0 });
    expect(r.feePotonganPersen).toBe(1000);
    expect(r.feeTetap).toBe(0);
    expect(r.feeTotal).toBe(1000);
  });

  it('pajak menaikkan HPP efektif sehingga laba turun (kasus pajak 1%)', () => {
    const tanpaPajak = hitungListing({ hargaReal: 9286, feePersen: 30, feeNominal: 1250, hpp: 3333 });
    const denganPajak = hitungListing({ hargaReal: 9286, feePersen: 30, feeNominal: 1250, hpp: 3333, pajakPersen: 1 });
    expect(denganPajak.hppEfektif).toBe(3366); // 3.333 x 1.01
    expect(denganPajak.laba).toBeLessThan(tanpaPajak.laba!);
  });

  it('mendeteksi rugi: harga 35.000, fee 30%, HPP 29.000', () => {
    const r = hitungListing({ hargaReal: 35000, feePersen: 30, feeNominal: 1250, hpp: 29000, pajakPersen: 1 });
    expect(r.laba).toBeLessThan(0);
    expect(r.marginPersen).toBeLessThan(0);
  });
});


describe('BARU: biaya operasional dipotong dari nilai jual', () => {
  it('memotong operasional dari diterima', () => {
    // 100.000 - fee 10% (10.000) - operasional 5% (5.000) = 85.000
    const r = hitungListing({ hargaReal: 100000, feePersen: 10, operasionalPersen: 5, hpp: 60000 });
    expect(r.biayaOperasional).toBe(5000);
    expect(r.diterima).toBe(85000);
    expect(r.laba).toBe(25000);
  });

  it('operasional menurunkan margin & laba', () => {
    const tanpa = hitungListing({ hargaReal: 100000, feePersen: 10, hpp: 60000 });
    const dengan = hitungListing({ hargaReal: 100000, feePersen: 10, operasionalPersen: 5, hpp: 60000 });
    expect(dengan.laba).toBeLessThan(tanpa.laba!);
    expect(dengan.marginPersen).toBeLessThan(tanpa.marginPersen!);
  });

  it('harga usulan memperhitungkan operasional', () => {
    // (100.000 + 1.250) / (1 - 0.10 - 0.05 - 0.20) = 101.250 / 0.65 = 155.769
    const r = hitungListing({
      hargaReal: 1, feePersen: 10, feeNominal: 1250, operasionalPersen: 5,
      hpp: 100000, targetMargin: 20,
    });
    expect(r.hargaUsulan).toBe(155770);
  });

  it('menolak fee + operasional + margin >= 100%', () => {
    const r = hitungListing({
      hargaReal: 100000, feePersen: 60, operasionalPersen: 20,
      hpp: 50000, targetMargin: 25,
    });
    expect(r.hargaUsulan).toBeNull();
    expect(r.alasan).toContain('Fee + operasional + target margin tidak boleh 100% atau lebih.');
  });

  it('menolak operasional 100% atau lebih', () => {
    const r = hitungListing({ hargaReal: 100000, feePersen: 10, operasionalPersen: 100, hpp: 50000 });
    expect(r.valid).toBe(false);
    expect(r.alasan).toContain('Biaya operasional harus 0 sampai kurang dari 100.');
  });

  it('operasional 0 tidak mengubah apa pun', () => {
    const a = hitungListing({ hargaReal: 100000, feePersen: 10, hpp: 60000 });
    const b = hitungListing({ hargaReal: 100000, feePersen: 10, operasionalPersen: 0, hpp: 60000 });
    expect(b.diterima).toBe(a.diterima);
    expect(b.biayaOperasional).toBe(0);
  });
});


describe('BUGFIX: targetTercapai berbasis margin, bukan selisih harga', () => {
  it('margin melebihi target → tercapai walau selisih harga negatif (efek Math.ceil)', () => {
    // HPP 5.000, fee 10%, target 40% -> harga usulan 10.000 (tepat)
    // harga real 9.999 -> selisih -1, tapi margin tetap > 40%
    const r = hitungListing({ hargaReal: 9999, feePersen: 10, hpp: 5000, targetMargin: 40 });
    expect(r.targetTercapai).toBe(true);
    expect(r.selisih).toBe(-1);
  });

  it('margin jauh di atas target → tercapai', () => {
    const r = hitungListing({ hargaReal: 16000, feePersen: 10, hpp: 5000, targetMargin: 40 });
    expect(r.marginAktual!).toBeGreaterThan(40);
    expect(r.targetTercapai).toBe(true);
  });

  it('margin di bawah target → TIDAK tercapai', () => {
    const r = hitungListing({ hargaReal: 9000, feePersen: 10, hpp: 5000, targetMargin: 40 });
    expect(r.marginAktual!).toBeLessThan(40);
    expect(r.targetTercapai).toBe(false);
  });

  it('toleransi Rp 1 menyerap pembulatan Math.ceil', () => {
    // selisih -1 masih dianggap tercapai bila margin sudah >= target
    const a = hitungListing({ hargaReal: 10000, feePersen: 10, hpp: 5000, targetMargin: 40 });
    const b = hitungListing({ hargaReal: 9999, feePersen: 10, hpp: 5000, targetMargin: 40 });
    expect(a.targetTercapai).toBe(true);
    expect(b.targetTercapai).toBe(true);
  });

  it('selisih -100 (jauh) tetap tidak tercapai bila margin kurang', () => {
    const r = hitungListing({ hargaReal: 9000, feePersen: 10, hpp: 5000, targetMargin: 40 });
    expect(r.selisih).toBe(-1000);
    expect(r.targetTercapai).toBe(false);
  });

  it('tanpa target margin → targetTercapai false', () => {
    const r = hitungListing({ hargaReal: 16000, feePersen: 10, hpp: 5000 });
    expect(r.targetTercapai).toBe(false);
  });

  it('adaHarga tetap sama dengan targetTercapai (kompatibilitas)', () => {
    const r = hitungListing({ hargaReal: 16000, feePersen: 10, hpp: 5000, targetMargin: 40 });
    expect(r.adaHarga).toBe(r.targetTercapai);
  });

  it('marginAktual sama dengan marginPersen', () => {
    const r = hitungListing({ hargaReal: 16000, feePersen: 10, hpp: 5000, targetMargin: 40 });
    expect(r.marginAktual).toBe(r.marginPersen);
  });
});

});
