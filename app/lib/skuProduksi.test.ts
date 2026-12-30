import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  hitungHppProduksi, rekomendasiHargaProduksi, hashKomponen, normalisasiKomponen,
  akarSku, saranKodeSku, escapeLike,
} = require('./skuProduksi');

describe('hitungHppProduksi — HPP dari komponen + jasa', () => {
  it('menjumlahkan bahan master, bahan manual, dan jasa', () => {
    const r = hitungHppProduksi([
      { tipe: 'bahan_master', komponenSkuId: 'sku-1', nama: 'Kran Angsa', qty: 1, hargaSatuan: 159733 },
      { tipe: 'bahan_master', komponenSkuId: 'sku-2', nama: 'Kunci Top', qty: 2, hargaSatuan: 101076 },
      { tipe: 'bahan_manual', nama: 'Kayu Triplex 3mm', qty: 3, hargaSatuan: 20000 },
      { tipe: 'bahan_manual', nama: 'Sekrup + Engsel', qty: 1, hargaSatuan: 25000 },
      { tipe: 'jasa', nama: 'Pengecatan', qty: 1, hargaSatuan: 75000 },
      { tipe: 'jasa', nama: 'Pembuatan', qty: 1, hargaSatuan: 150000 },
    ]);

    expect(r.subtotalMaster).toBe(159733 + 202152);
    expect(r.subtotalManual).toBe(60000 + 25000);
    expect(r.subtotalJasa).toBe(75000 + 150000);
    expect(r.totalHpp).toBe(361885 + 85000 + 225000);
    expect(r.jumlahMaster).toBe(2);
    expect(r.jumlahManual).toBe(2);
    expect(r.jumlahJasa).toBe(2);
    expect(r.valid).toBe(true);
  });

  it('qty jasa selalu dianggap 1', () => {
    const r = hitungHppProduksi([{ tipe: 'jasa', nama: 'Pengecatan', qty: 5, hargaSatuan: 75000 }]);
    expect(r.items[0].qty).toBe(1);
    expect(r.totalHpp).toBe(75000);
  });

  it('menolak komponen tanpa harga', () => {
    const r = hitungHppProduksi([{ tipe: 'bahan_manual', nama: 'Kayu', qty: 1, hargaSatuan: 0 }]);
    expect(r.items[0].valid).toBe(false);
    expect(r.alasan).toContain('Harga satuan harus lebih dari 0.');
  });

  it('menolak bahan manual tanpa nama', () => {
    const r = hitungHppProduksi([{ tipe: 'bahan_manual', nama: '', qty: 1, hargaSatuan: 1000 }]);
    expect(r.alasan).toContain('Nama bahan manual wajib diisi.');
  });

  it('menolak bahan master tanpa komponenSkuId', () => {
    const r = hitungHppProduksi([{ tipe: 'bahan_master', nama: 'X', qty: 1, hargaSatuan: 1000 }]);
    expect(r.alasan).toContain('SKU bahan wajib dipilih.');
  });

  it('menolak qty 0 pada bahan', () => {
    const r = hitungHppProduksi([{ tipe: 'bahan_manual', nama: 'Kayu', qty: 0, hargaSatuan: 1000 }]);
    expect(r.alasan).toContain('Jumlah bahan harus lebih dari 0.');
  });

  it('daftar kosong -> tidak valid', () => {
    const r = hitungHppProduksi([]);
    expect(r.totalHpp).toBe(0);
    expect(r.valid).toBe(false);
    expect(r.alasan).toContain('Belum ada komponen atau biaya jasa.');
  });

  it('aman untuk input bukan array', () => {
    expect(hitungHppProduksi(null).totalHpp).toBe(0);
    expect(hitungHppProduksi(undefined).valid).toBe(false);
  });
});

describe('normalisasiKomponen', () => {
  it('menerima nama snake_case maupun camelCase', () => {
    const a = normalisasiKomponen({ tipe: 'bahan_manual', nama_bebas: 'Kayu', qty: 2, harga_satuan: 5000 });
    const b = normalisasiKomponen({ tipe: 'bahan_manual', namaBebas: 'Kayu', qty: 2, hargaSatuan: 5000 });
    expect(a.subtotal).toBe(10000);
    expect(a.subtotal).toBe(b.subtotal);
  });

  it('tipe tidak dikenal dianggap bahan_manual', () => {
    expect(normalisasiKomponen({ tipe: 'xyz', nama: 'A', qty: 1, hargaSatuan: 1 }).tipe).toBe('bahan_manual');
  });

  it('qty pecahan didukung (mis. 0.5 meter)', () => {
    const r = normalisasiKomponen({ tipe: 'bahan_manual', nama: 'Kabel', qty: 0.5, hargaSatuan: 10000 });
    expect(r.subtotal).toBe(5000);
  });
});

describe('rekomendasiHargaProduksi — harga jual dari HPP produksi', () => {
  it('menghasilkan margin tepat sesuai target', () => {
    const r = rekomendasiHargaProduksi(689885, {
      feePersen: 30, feeLain: 0, feeNominal: 1250,
      pajakPersen: 1, operasionalPersen: 0, diskonPersen: 0, targetMargin: 40,
    });
    expect(r.valid).toBe(true);
    expect(r.margin).toBeCloseTo(40, 0);
    expect(r.laba).toBeGreaterThan(0);
  });

  it('HPP 0 -> tidak valid', () => {
    const r = rekomendasiHargaProduksi(0, { targetMargin: 40 });
    expect(r.valid).toBe(false);
    expect(r.hargaJual).toBeNull();
  });

  it('target margin 0 -> tidak valid', () => {
    const r = rekomendasiHargaProduksi(100000, { targetMargin: 0 });
    expect(r.valid).toBe(false);
    expect(r.alasan).toContain('Target margin harus 0 sampai kurang dari 100.');
  });

  it('fee >= 100% -> tidak valid', () => {
    const r = rekomendasiHargaProduksi(100000, { feePersen: 100, targetMargin: 30 });
    expect(r.valid).toBe(false);
    expect(r.alasan.some((a: string) => a.includes('tidak bisa dihitung'))).toBe(true);
  });

  it('diskon 100% -> harga tidak terhingga, ditolak', () => {
    const r = rekomendasiHargaProduksi(100000, { feePersen: 25, diskonPersen: 100, targetMargin: 40 });
    // penyebut2 = faktorFee × 0 = 0 -> Math.ceil(Infinity) bukan angka wajar
    expect(Number.isFinite(r.hargaJual ?? 0) && (r.hargaJual ?? 0) > 0).toBe(false);
  });

  it('diskon menaikkan harga jual yang dibutuhkan', () => {
    const tanpa = rekomendasiHargaProduksi(100000, { feePersen: 25, targetMargin: 40 });
    const dengan = rekomendasiHargaProduksi(100000, { feePersen: 25, targetMargin: 40, diskonPersen: 10 });
    expect(dengan.hargaJual!).toBeGreaterThan(tanpa.hargaJual!);
    expect(dengan.margin).toBeCloseTo(40, 0);
  });

  it('pajak menaikkan harga jual', () => {
    const tanpa = rekomendasiHargaProduksi(100000, { feePersen: 25, targetMargin: 40 });
    const dengan = rekomendasiHargaProduksi(100000, { feePersen: 25, targetMargin: 40, pajakPersen: 11 });
    expect(dengan.hargaJual!).toBeGreaterThan(tanpa.hargaJual!);
  });
});

describe('hashKomponen — deteksi perubahan HPP bahan', () => {
  const dasar = [
    { tipe: 'bahan_master', komponenSkuId: 'sku-1', qty: 1, hargaSatuan: 100000 },
    { tipe: 'jasa', nama: 'Pengecatan', hargaSatuan: 50000 },
  ];

  it('hash sama untuk komponen identik', () => {
    expect(hashKomponen(dasar)).toBe(hashKomponen([...dasar]));
  });

  it('urutan komponen tidak mengubah hash', () => {
    expect(hashKomponen(dasar)).toBe(hashKomponen([...dasar].reverse()));
  });

  it('perubahan harga satuan mengubah hash', () => {
    const berubah = [dasar[0], { ...dasar[1], hargaSatuan: 60000 }];
    expect(hashKomponen(berubah)).not.toBe(hashKomponen(dasar));
  });

  it('perubahan qty mengubah hash', () => {
    const berubah = [{ ...dasar[0], qty: 2 }, dasar[1]];
    expect(hashKomponen(berubah)).not.toBe(hashKomponen(dasar));
  });

  it('penambahan komponen mengubah hash', () => {
    const berubah = [...dasar, { tipe: 'bahan_manual', nama: 'Lem', qty: 1, hargaSatuan: 10000 }];
    expect(hashKomponen(berubah)).not.toBe(hashKomponen(dasar));
  });
});

describe('akarSku & saranKodeSku — saran kode unik saat bentrok', () => {
  it('membuang satu suffix varian', () => {
    expect(akarSku('LEMARI-RAKIT')).toBe('LEMARI');
    expect(akarSku('LEMARI-COATING')).toBe('LEMARI');
    expect(akarSku('LEMARI')).toBe('LEMARI');
  });

  it('membuang suffix yang menumpuk', () => {
    expect(akarSku('LEMARI-RAKIT-COATING')).toBe('LEMARI');
    expect(akarSku('LEMARI-SET-ASSY-COV')).toBe('LEMARI');
  });

  it('tidak menghasilkan saran yang menumpuk suffix lama', () => {
    const saran = saranKodeSku('LEMARI-RAKIT', () => false);
    expect(saran).toContain('LEMARI-COATING');
    expect(saran.every((s: string) => !s.includes('-RAKIT-COATING'))).toBe(true);
  });

  it('melewati kode yang sudah terpakai', () => {
    const terpakai = new Set(['LEMARI-COATING', 'LEMARI-RAKIT']);
    const saran = saranKodeSku('LEMARI', (c: string) => terpakai.has(c));
    expect(saran).not.toContain('LEMARI-COATING');
    expect(saran).not.toContain('LEMARI-RAKIT');
    expect(saran[0]).toBe('LEMARI-SET');
  });

  it('membatasi jumlah saran', () => {
    expect(saranKodeSku('X', () => false).length).toBe(3);
    expect(saranKodeSku('X', () => true)).toHaveLength(0);
  });

  it('tidak menyarankan kode yang sama dengan input', () => {
    expect(saranKodeSku('LEMARI-COATING', () => false)).not.toContain('LEMARI-COATING');
  });

  it('input kosong -> tanpa saran', () => {
    expect(saranKodeSku('', () => false)).toHaveLength(0);
  });
});

describe('escapeLike — wildcard LIKE tidak dianggap pola', () => {
  it('escape % dan _', () => {
    expect(escapeLike('AB%1')).toBe('AB\\%1');
    expect(escapeLike('AB_1')).toBe('AB\\_1');
  });

  it('kode biasa tidak berubah', () => {
    expect(escapeLike('LM-WASTAFEL-01')).toBe('LM-WASTAFEL-01');
  });
});
