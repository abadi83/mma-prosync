import { describe, it, expect, beforeEach, vi } from 'vitest';

/**
 * Uji service Master SKU (DB di-mock) untuk memastikan penambahan sub kategori
 * TIDAK merusak alur lama:
 *   * posisi parameter INSERT tetap benar untuk kolom-kolom sebelumnya;
 *   * impor lama yang tidak mengirim sub kategori tidak menghapus isian yang sudah ada.
 */

const queryMock = vi.fn(async (sql: string, _params: any[] = []) => {
  const s = sql.replace(/\s+/g, ' ').trim();
  if (s.startsWith('INSERT INTO sku_master')) return { rows: [{ id: 'sku-1', sku: 'A-1' }], rowCount: 1 };
  if (s.startsWith('UPDATE sku_master SET')) return { rows: [{ id: 'sku-1', sku: 'A-1', sub_kategori: 'Semen' }], rowCount: 1 };
  return { rows: [{ id: 'sku-1', sku: 'A-1', nama: 'Besi', sub_kategori: 'Besi Beton' }], rowCount: 1 };
});

vi.mock('@/lib/db', () => ({
  query: (sql: string, params?: any[]) => queryMock(sql, params),
  queryRow: async (sql: string, params?: any[]) => (await queryMock(sql, params)).rows[0] || null,
  queryRows: async (sql: string, params?: any[]) => (await queryMock(sql, params)).rows,
}));

import { createSku, updateSku, getSkuByCode } from './skuMasterService';

beforeEach(() => { queryMock.mockClear(); });

const dasar = {
  sku: 'A-1', nama: 'Besi Beton 10mm', grade: 'A', kodeSupplierVarian: '',
  statusEditGambar: '', statusUploadToko: '', supplier: 'PT Baja', kategori: 'Besi dan Baja',
  satuan: 'batang', hargaModalLama: 1000, hargaBaru: 1200, hargaJual: 1500,
  diskonPersen: 0, hargaDiskon: 0, stok: 3, minStok: 1, aktif: 1, perubahanHargaBeli: '',
  videoKonten: false, gambarToko: '', paketBesar: false, parentSku: '', tipeStok: 'mandiri' as const,
};

describe('skuMasterService — sub kategori', () => {
  it('sub kategori ikut tersimpan pada posisi parameter yang benar', async () => {
    await createSku({ ...dasar, subKategori: 'Besi Beton' });
    const call = queryMock.mock.calls.find(c => String(c[0]).startsWith('INSERT INTO sku_master'))!;
    const params = call[1] as any[];
    // $9 = kategori, $10 = sub kategori, $11 = satuan (kolom lama tidak bergeser).
    expect(params[8]).toBe('Besi dan Baja');
    expect(params[9]).toBe('Besi Beton');
    expect(params[10]).toBe('batang');
    expect(params[11]).toBe(1000);
  });

  it('impor lama tanpa sub kategori mengirim string kosong (tidak menimpa isian lama)', async () => {
    await createSku({ ...dasar });
    const call = queryMock.mock.calls.find(c => String(c[0]).startsWith('INSERT INTO sku_master'))!;
    expect((call[1] as any[])[9]).toBe('');
    // Aturan "jangan timpa bila kosong" diputuskan di SQL (EXCLUDED.sub_kategori = '').
    expect(String(call[0])).toContain("EXCLUDED.sub_kategori = ''");
  });

  it('updateSku menulis kolom sub_kategori hanya bila dikirim', async () => {
    await updateSku('sku-1', { subKategori: 'Semen' });
    const call = queryMock.mock.calls.find(c => String(c[0]).startsWith('UPDATE sku_master SET'))!;
    expect(String(call[0])).toContain('sub_kategori = $1');
    expect((call[1] as any[])[0]).toBe('Semen');
  });

  it('getSkuByCode memetakan sub_kategori dari DB ke subKategori', async () => {
    const item = await getSkuByCode('A-1');
    expect(item?.subKategori).toBe('Besi Beton');
  });
});
