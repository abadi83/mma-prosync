import { describe, expect, it } from 'vitest';
import { hitungUsulanTayang } from './skuListingUsulan';

const dasar = { harga: 8940, hpp: 6313, feePersen: 30, feeNominal: 1250, operasionalPersen: 0, pajakPersen: 0, targetMargin: 20, diskonPersen: 0, diskonNominal: 0 };

describe('usulan harga tayang', () => {
  it('menggunakan target override dan menjamin margin setelah pembulatan', () => {
    const hasil = hitungUsulanTayang(dasar)!;
    expect(hasil.hargaUsulan).toBe(13060);
    expect(hasil.hasil.marginAktual).toBeGreaterThanOrEqual(20);
    expect(hitungUsulanTayang({ ...dasar, targetMargin: 40 })!.hargaUsulan).toBeGreaterThan(hasil.hargaUsulan);
  });
  it('memperhitungkan diskon persen dan nominal serta harga manual', () => {
    const hasil = hitungUsulanTayang({ ...dasar, harga: 15000, diskonPersen: 10, diskonNominal: 500 })!;
    expect(hasil.saatIni.hargaSetelahDiskon).toBe(13000);
    expect(hasil.hasil.marginAktual).toBeGreaterThanOrEqual(20);
    expect(hasil.hargaUsulan).toBeGreaterThan(13059);
  });
  it('menolak target, diskon atau biaya yang tidak memungkinkan', () => {
    expect(hitungUsulanTayang({ ...dasar, targetMargin: 100 })).toBeNull();
    expect(hitungUsulanTayang({ ...dasar, diskonPersen: 100 })).toBeNull();
    expect(hitungUsulanTayang({ ...dasar, feePersen: 100 })).toBeNull();
  });
});
