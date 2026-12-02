import { expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import type { SkuItem } from '@/app/context/SkuContext';
import { buildSkuWorkbook } from './skuExport';

it('mengekspor semua baris, kode sebagai teks, dan kolom sesuai posisi impor', () => {
  const item: SkuItem = {
    id: '1', sku: '00012', nama: 'Produk', grade: 'A', kodeSupplierVarian: '007',
    statusEditGambar: '', statusUploadToko: '', supplier: 'Supplier', kategori: 'Kategori', satuan: 'pcs',
    hargaModalLama: 900, hargaBaru: 1000, hargaJual: 2000, diskonPersen: 5, hargaDiskon: 1900,
    stok: 7, minStok: 1, aktif: 0, perubahanHargaBeli: '', videoKonten: false,
    gambarToko: '', paketBesar: true, parentSku: '00001', tipeStok: 'share',
  };
  const bytes = XLSX.write(buildSkuWorkbook([item, { ...item, id: '2', sku: '00013' }]), { type: 'array', bookType: 'xlsx' });
  const sheet = XLSX.read(bytes, { type: 'array' }).Sheets['Master SKU'];
  expect(sheet['!ref']).toBe('A1:X3');
  expect(sheet.A2).toMatchObject({ t: 's', v: '00012' });
  expect(sheet.A3.v).toBe('00013');
  expect(sheet.L2.v).toBe(2000);
  expect(sheet.Q2.v).toBe(0);
  expect(sheet.S2.v).toBe('00001');
});
