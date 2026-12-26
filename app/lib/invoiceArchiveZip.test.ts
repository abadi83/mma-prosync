import { expect, it } from 'vitest';
import { CFB, read } from 'xlsx';
import { buildInvoiceArchiveZip } from './invoiceArchiveZip';

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aHuoAAAAASUVORK5CYII=';
const jpeg = 'data:image/jpeg;base64,/9j/2Q==';
const line = { id: '1', noPO: '0001/AA', tanggal: '2026-12-25', supplierId: 's1', supplierNama: 'Toko', sku: '0002', namaSku: 'Barang', qty: 2, hargaBeli: 500, total: 1000, metodeBayar: 'cash', dibayar: 1000, sisaTagihan: 0, jatuhTempo: '', lunas: true };

it('round-trips Excel and photo paths, separates dates and deduplicates photos per PO', () => {
  const zip = CFB.read(new Uint8Array(buildInvoiceArchiveZip([
    { ...line, fotoBase64: png, fotoBase64List: [png, jpeg] },
    { ...line, id: '2', fotoBase64: png },
    { ...line, id: '3', tanggal: '2026-12-26', fotoBase64: png },
    { ...line, id: '4', noPO: '0003' },
  ])), { type: 'array' });
  const workbook = read(CFB.find(zip, 'Arsip-Invoice.xlsx').content, { type: 'array' });
  expect(workbook.SheetNames).toEqual(['Invoice', 'Item PO', 'Foto']);
  expect(workbook.Sheets.Invoice.B2.v).toBe('0001/AA');
  expect(workbook.Sheets.Invoice.C3.v).toBe('2026-12-26');
  expect(workbook.Sheets.Invoice.H4.v).toBe(0);
  expect(workbook.Sheets['Item PO']['!ref']).toBe('A1:N5');
  const sheet = workbook.Sheets.Foto;
  expect(sheet['!ref']).toBe('A1:E4');
  expect(sheet.E4.v).not.toBe(sheet.E2.v);
  for (const [row, source] of [[2, png], [3, jpeg], [4, png]] as const) {
    const entry = CFB.find(zip, '/' + sheet[`E${row}`].v);
    expect(Buffer.from(entry.content).toString('base64')).toBe(source.split(',')[1]);
  }
});

it('reports malformed photos instead of silently omitting them', () => {
  expect(() => buildInvoiceArchiveZip([{ ...line, fotoBase64: 'data:image/png;base64,A' }])).toThrow('0001/AA (2026-12-25)');
});
