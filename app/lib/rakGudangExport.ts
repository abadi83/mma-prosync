import { utils } from 'xlsx';
import { AMBALAN_LIST, MAX_AMBALAN, type RakGudangItem } from '@/app/lib/rakGudang';

export function buildRakGudangWorkbook(racks: readonly RakGudangItem[]) {
  const summary = utils.aoa_to_sheet([
    ['Total Rak', racks.length],
    ['Susun per Rak', MAX_AMBALAN],
    ['Total Penempatan SKU', racks.reduce((total, rak) => total + rak.skus.length, 0)],
    [],
    ['Nomor Rak', 'Nama / Lokasi Rak', 'Jumlah Penempatan SKU'],
    ...racks.map(rak => [rak.nomor, rak.nama, rak.skus.length]),
  ]);
  summary['!cols'] = [{ wch: 24 }, { wch: 30 }, { wch: 26 }];

  const detail = utils.aoa_to_sheet([
    ['Nomor Rak', 'Nama / Lokasi Rak', 'Susun', 'Jumlah SKU di Susun', 'Kode SKU', 'Nama Produk', 'Catatan'],
    ...racks.flatMap(rak => AMBALAN_LIST.flatMap(ambalan => {
      const items = rak.skus.filter(item => item.ambalan === ambalan);
      const posisi = [rak.nomor, rak.nama, `S${ambalan}`, items.length];
      return items.length === 0
        ? [[...posisi, '', '', '']]
        : items.map(item => [...posisi, item.sku, item.namaSku, item.catatan]);
    })),
  ]);
  detail['!cols'] = [14, 30, 10, 23, 22, 36, 36].map(wch => ({ wch }));
  detail['!autofilter'] = { ref: detail['!ref']! };

  const workbook = utils.book_new();
  utils.book_append_sheet(workbook, summary, 'Ringkasan Rak');
  utils.book_append_sheet(workbook, detail, 'Posisi SKU');
  return workbook;
}
