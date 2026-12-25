import { utils } from 'xlsx';

interface PurchaseLine {
  noPO: string;
  tanggal: string;
  jatuhTempo: string;
  supplierNama: string;
  sku: string;
  namaSku: string;
  qty: number;
  hargaBeli: number;
  total: number;
  metodeBayar: string;
  lunas: boolean;
}

export function buildHppPurchaseWorkbook(purchases: readonly PurchaseLine[]) {
  const ordered = [...purchases].sort((a, b) =>
    (b.tanggal || '').localeCompare(a.tanggal || '') || (a.noPO || '').localeCompare(b.noPO || ''),
  );
  const sheet = utils.aoa_to_sheet([
    ['No. PO', 'Tanggal Pembelian', 'Jatuh Tempo', 'Supplier', 'Kode SKU', 'Nama Produk', 'Qty', 'Harga Beli / Unit (Rp)', 'Total Item (Rp)', 'Metode Bayar', 'Status Bayar'],
    ...ordered.map(p => [p.noPO || '', p.tanggal || '', p.jatuhTempo || '', p.supplierNama, p.sku, p.namaSku, p.qty, p.hargaBeli, p.total, p.metodeBayar, p.lunas ? 'Lunas' : 'Belum Lunas']),
  ]);
  sheet['!cols'] = [24, 20, 16, 30, 22, 36, 10, 24, 20, 16, 16].map(wch => ({ wch }));
  if (sheet['!ref']) sheet['!autofilter'] = { ref: sheet['!ref'] };
  const workbook = utils.book_new();
  utils.book_append_sheet(workbook, sheet, 'Pembelian HPP SKU');
  return workbook;
}
