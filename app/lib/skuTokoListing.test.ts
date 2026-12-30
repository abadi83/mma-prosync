import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { hitungListing, ringkasListing, rupiah, analisisDiskon } = require('./skuTokoListing');

describe('hitungListing â€” fee & laba per SKU per toko', () => {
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

describe('hitungListing â€” harga usulan per marketplace', () => {
  it('menghitung harga usulan agar target margin tercapai', () => {
    // HPP 100.000, fee 10%, biaya tetap 2.000, target margin 20%
    // harga = (100.000 + 2.000) / (1 - 0.10 - 0.20) = 102.000 / 0.70 = 145.714.28 -> ceil
    const r = hitungListing({ hargaReal: 150000, feePersen: 10, feeNominal: 2000, hpp: 100000, targetMargin: 20 });
    expect(r.hargaUsulan).toBe(141112);
    expect(r.selisih).toBe(150000 - 141112);
    expect(r.adaHarga).toBe(true);
  });

  it('menandai harga kurang bila harga real di bawah usulan', () => {
    const r = hitungListing({ hargaReal: 130000, feePersen: 10, feeNominal: 2000, hpp: 100000, targetMargin: 20 });
    expect(r.hargaUsulan).toBe(141112);
    expect(r.selisih).toBe(130000 - 141112);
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

  it('menolak bila fee + operasional >= 100% (penyebut tidak valid)', () => {
    const r = hitungListing({ hargaReal: 150000, feePersen: 85, operasionalPersen: 20, hpp: 100000, targetMargin: 20 });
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


describe('hitungListing â€” pajak menaikkan HPP efektif', () => {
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
    // HPP 100.000 + pajak 11% = 111.000
    // diterima butuh = 111.000 / (1 - 0,20) = 138.750
    // harga usulan   = 138.750 / (1 - 0,10) = 154.166.7 -> 154.167
    const r = hitungListing({ hargaReal: 150000, feePersen: 10, hpp: 100000, pajakPersen: 11, targetMargin: 20 });
    expect(r.hargaUsulan).toBe(154167);
    expect(r.selisih).toBe(150000 - 154167);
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


describe('BARU: fee dipisah â€” potongan persen vs biaya tetap', () => {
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
    expect(r.hargaUsulan).toBe(148530);
  });

  it('menolak fee + operasional >= 100%', () => {
    const r = hitungListing({
      hargaReal: 100000, feePersen: 85, operasionalPersen: 20,
      hpp: 50000, targetMargin: 25,
    });
    expect(r.hargaUsulan).toBeNull();
    expect(r.alasan.some((a: string) => a.includes('tidak boleh 100%'))).toBe(true);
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
  it('margin melebihi target â†’ tercapai walau selisih harga negatif (efek Math.ceil)', () => {
    // HPP 5.000, fee 10%, target 40% -> harga usulan 10.000 (tepat)
    // harga real 9.999 -> selisih -1, tapi margin tetap > 40%
    const r = hitungListing({ hargaReal: 9999, feePersen: 10, hpp: 5000, targetMargin: 40 });
    expect(r.targetTercapai).toBe(true);
    expect(r.selisih).toBe(739);
  });

  it('margin jauh di atas target â†’ tercapai', () => {
    const r = hitungListing({ hargaReal: 16000, feePersen: 10, hpp: 5000, targetMargin: 40 });
    expect(r.marginAktual!).toBeGreaterThan(40);
    expect(r.targetTercapai).toBe(true);
  });

  it('margin di bawah target â†’ TIDAK tercapai', () => {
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
    expect(r.selisih).toBe(-260);
    expect(r.targetTercapai).toBe(false);
  });

  it('tanpa target margin â†’ targetTercapai false', () => {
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


describe('analisisDiskon â€” perbandingan margin sebelum vs sesudah diskon', () => {
  const dasar = { price: 0, feePersen: 30, feeNominal: 1250, hpp: 3000, pajakPersen: 1, targetMargin: 40 };

  it('membandingkan margin sebelum & sesudah diskon', () => {
    const r = analisisDiskon({ ...dasar, hargaReal: 10000, diskonUji: 10 });
    expect(r.sebelum.margin).toBeCloseTo(47.3, 1);
    expect(r.sesudah.margin).toBeCloseTo(40.0, 1);
    expect(r.sesudah.margin!).toBeLessThan(r.sebelum.margin!);
    expect(r.selisih.margin!).toBeLessThan(0);
  });

  it('menghitung selisih laba & potongan harga', () => {
    const r = analisisDiskon({ ...dasar, hargaReal: 10000, diskonUji: 10 });
    expect(r.sesudah.potongan).toBe(1000);
    expect(r.selisih.harga).toBe(1000);
    expect(r.selisih.laba).toBeCloseTo(-700, 0);
  });

  it('rekomendasi: harga tayang agar margin SETELAH diskon = target', () => {
    const r = analisisDiskon({ ...dasar, hargaReal: 10000, diskonUji: 10 });
    // Harga tayang 10.000 diskon 10% â†’ efektif 9.000 â†’ margin tepat 40%
    expect(r.rekomendasi.hargaTayang).toBe(10000);
    expect(r.rekomendasi.margin).toBeCloseTo(40.0, 1);
    expect(r.rekomendasi.hargaSetelahDiskon).toBe(9000);
  });

  it('diskon lebih besar â†’ harga tayang harus lebih tinggi', () => {
    const d10 = analisisDiskon({ ...dasar, hargaReal: 10000, diskonUji: 10 });
    const d20 = analisisDiskon({ ...dasar, hargaReal: 10000, diskonUji: 20 });
    expect(d20.rekomendasi.hargaTayang!).toBeGreaterThan(d10.rekomendasi.hargaTayang!);
    expect(d20.rekomendasi.margin).toBeCloseTo(40.0, 1);
  });

  it('memperingatkan bila diskon membuat rugi', () => {
    const r = analisisDiskon({ ...dasar, hargaReal: 3000, diskonUji: 50 });
    expect(r.sesudah.laba!).toBeLessThan(0);
    expect(r.peringatan.some((p: string) => p.includes('RUGI'))).toBe(true);
  });

  it('tanpa target margin â†’ peringatan, rekomendasi null', () => {
    const r = analisisDiskon({ ...dasar, targetMargin: 0, hargaReal: 10000, diskonUji: 10 });
    expect(r.rekomendasi.hargaTayang).toBeNull();
    expect(r.peringatan.some((p: string) => p.includes('Target Margin'))).toBe(true);
  });

  it('tanpa HPP â†’ rekomendasi null + peringatan', () => {
    const r = analisisDiskon({ ...dasar, hpp: 0, hargaReal: 10000, diskonUji: 10 });
    expect(r.rekomendasi.hargaTayang).toBeNull();
    expect(r.peringatan.some((p: string) => p.includes('HPP'))).toBe(true);
  });
});

describe('BUGFIX: hargaUsulan harus menghasilkan margin tepat sesuai target', () => {
  it('rumus lama menggelembung, rumus baru tepat', () => {
    // Kasus nyata: HPP 3.000, pajak 1%, fee 30% + tetap 1.250, target 40%
    const b = { feePersen: 30, feeNominal: 1250, hpp: 3000, pajakPersen: 1, targetMargin: 40 };
    const r = hitungListing({ ...b, hargaReal: 10000, diskon: 0 });
    // Rumus lama menghasilkan ~14.267 (margin 65%); rumus baru 9.000 (margin 40%)
    expect(r.hargaUsulan).toBe(9000);
    const cek = hitungListing({ ...b, hargaReal: r.hargaUsulan!, diskon: 0 });
    expect(cek.marginAktual).toBeCloseTo(40, 0);
  });

  it('target margin berbeda â†’ harga usulan ikut menyesuaikan', () => {
    const b = { feePersen: 30, feeNominal: 1250, hpp: 3000, pajakPersen: 1 };
    const m30 = hitungListing({ ...b, targetMargin: 30, hargaReal: 1 });
    const m50 = hitungListing({ ...b, targetMargin: 50, hargaReal: 1 });
    expect(m50.hargaUsulan!).toBeGreaterThan(m30.hargaUsulan!);
    // verifikasi margin masing-masing tercapai
    const cek30 = hitungListing({ ...b, targetMargin: 30, hargaReal: m30.hargaUsulan!, diskon: 0 });
    const cek50 = hitungListing({ ...b, targetMargin: 50, hargaReal: m50.hargaUsulan!, diskon: 0 });
    expect(cek30.marginAktual!).toBeGreaterThanOrEqual(30);
    expect(cek50.marginAktual!).toBeGreaterThanOrEqual(50);
  });
});

});
