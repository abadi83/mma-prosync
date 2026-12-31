import { describe, it, expect } from 'vitest';
import {
  KATEGORI_CADANGAN, kategoriDariSub, opsiKategori, opsiSubKategori, subDariKategori,
  type KategoriPilihan,
} from './kategoriSku';

const daftar: KategoriPilihan[] = [
  { id: 'k1', kode: 'K01', nama: 'Material Dasar', urutan: 1, sub: [
    { id: 's1', kode: 'K01-01', nama: 'Semen', urutan: 1 },
    { id: 's2', kode: 'K01-02', nama: 'Pasir', urutan: 2 },
  ] },
  { id: 'k2', kode: 'K07', nama: 'Listrik dan Lampu', urutan: 2, sub: [
    { id: 's3', kode: 'K07-01', nama: 'Kabel', urutan: 1 },
  ] },
];

describe('kategoriSku (daftar pilihan kategori & sub kategori)', () => {
  it('daftar cadangan berisi 14 kategori dengan sub kategori', () => {
    expect(KATEGORI_CADANGAN).toHaveLength(14);
    const semen = KATEGORI_CADANGAN.find(k => k.nama === 'Material Dasar');
    expect(semen?.sub.map(s => s.nama)).toContain('Semen');
  });

  it('subDariKategori mencocokkan nama tanpa peduli huruf besar/kecil', () => {
    expect(subDariKategori(daftar, 'material dasar').map(s => s.nama)).toEqual(['Semen', 'Pasir']);
    expect(subDariKategori(daftar, 'Tidak Ada')).toEqual([]);
    expect(subDariKategori(daftar, '')).toEqual([]);
  });

  it('kategoriDariSub mencari kategori dari nama sub kategori', () => {
    expect(kategoriDariSub(daftar, 'kabel')).toBe('Listrik dan Lampu');
    expect(kategoriDariSub(daftar, 'Semen')).toBe('Material Dasar');
    expect(kategoriDariSub(daftar, 'Entah')).toBe('');
  });

  it('opsiKategori menambahkan nilai lama tanpa duplikat', () => {
    const hasil = opsiKategori(daftar, ['Material Dasar', 'TOOLS', 'tools', '']);
    expect(hasil.slice(0, 2)).toEqual(['Material Dasar', 'Listrik dan Lampu']);
    // 'Material Dasar' sudah ada di daftar baku; 'tools'/'TOOLS' hanya muncul sekali.
    expect(hasil).toHaveLength(3);
    expect(hasil[2]).toBe('TOOLS');
  });

  it('opsiSubKategori mengikuti kategori terpilih + nilai lama', () => {
    expect(opsiSubKategori(daftar, 'Listrik dan Lampu')).toEqual(['Kabel']);
    expect(opsiSubKategori(daftar, 'Listrik dan Lampu', ['Fitting Lama'])).toEqual(['Kabel', 'Fitting Lama']);
    // Kategori kosong → hanya nilai lama yang ditampilkan (sub belum bisa dipilih).
    expect(opsiSubKategori(daftar, '', ['Semen'])).toEqual(['Semen']);
  });
});
