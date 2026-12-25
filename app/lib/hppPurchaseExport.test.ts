import { expect, it } from 'vitest';
import { read, utils, write } from 'xlsx';
import { buildHppPurchaseWorkbook } from '@/app/lib/hppPurchaseExport';

it('mengekspor semua tanggal dan menyimpan No. PO sebagai teks per item', () => {
  const line = { noPO: '0001', tanggal: '2024-01-01', jatuhTempo: '2024-02-01', supplierNama: 'Supplier', sku: '001', namaSku: 'Produk', qty: 2, hargaBeli: 100, total: 200, metodeBayar: 'dp', lunas: false };
  const workbook = buildHppPurchaseWorkbook([
    line, { ...line, noPO: 'PO-2', tanggal: '2026-12-25' }, { ...line, sku: '002' },
  ]);
  const exported = read(write(workbook, { type: 'array', bookType: 'xlsx' }), { type: 'array' });
  const rows = utils.sheet_to_json(exported.Sheets['Pembelian HPP SKU']);
  expect(rows).toEqual([
    expect.objectContaining({ 'No. PO': 'PO-2', 'Tanggal Pembelian': '2026-12-25' }),
    expect.objectContaining({ 'No. PO': '0001', 'Tanggal Pembelian': '2024-01-01', 'Jatuh Tempo': '2024-02-01', 'Kode SKU': '001', 'Total Item (Rp)': 200 }),
    expect.objectContaining({ 'No. PO': '0001', 'Kode SKU': '002' }),
  ]);
});
