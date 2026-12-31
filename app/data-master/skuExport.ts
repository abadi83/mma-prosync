import * as XLSX from 'xlsx';
import type { SkuItem } from '@/app/context/SkuContext';

export function buildSkuWorkbook(skus: readonly SkuItem[]) {
  // Urutan kolom mengikuti importer Master SKU (kolom "Sub Kategori" ada tepat
  // setelah "Kategori", sama seperti yang dibaca ulang oleh importer).
  const rows = skus.map(s => [
    s.sku, s.nama, s.grade, s.kodeSupplierVarian, s.statusEditGambar, s.statusUploadToko,
    s.supplier, s.kategori, s.subKategori ?? '', s.satuan, s.hargaModalLama, s.hargaBaru, s.hargaJual,
    s.diskonPersen, s.hargaDiskon, s.stok, s.minStok, s.aktif, s.perubahanHargaBeli,
    s.parentSku, s.tipeStok, s.paketBesar, s.videoKonten, s.createdAt ?? '', s.id,
  ]);
  const sheet = XLSX.utils.aoa_to_sheet([
    ['SKU', 'Nama', 'Grade', 'Kode Supplier Varian', 'Status Edit Gambar', 'Status Upload Toko',
      'Supplier', 'Kategori', 'Sub Kategori', 'Satuan', 'Harga Modal Lama', 'Harga Beli Baru', 'Harga Jual',
      'Diskon (%)', 'Harga Diskon', 'Stok', 'Min Stok', 'Aktif', 'Perubahan Harga Beli',
      'SKU Induk', 'Tipe Stok', 'Paket Besar', 'Video Konten', 'Tanggal Dibuat', 'ID'],
    ...rows,
  ]);
  sheet['!autofilter'] = { ref: sheet['!ref']! };
  sheet['!cols'] = Array.from({ length: 25 }, (_, i) => ({ wch: i === 1 ? 36 : 22 }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Master SKU');
  return workbook;
}
