import { utils } from 'xlsx';

type Expense = { kategori: string; tanggal: string; subKategori?: string };
type Opex = Expense & { namaItem: string; supplierNama: string; qty: number; satuan: string; hargaSatuan: number; total: number };
type Biaya = Expense & { deskripsi: string; jumlah: number; nonTunai?: boolean };
type Row = (string | number)[];

function buildWorkbook<T extends Expense>(
  records: readonly T[], categories: readonly string[], subcategories: Record<string, string[]>,
  headers: Row, widths: number[], toRow: (record: T) => Row,
) {
  const workbook = utils.book_new();
  const groups = new Map<string, { subs: Set<string>; rows: Row[] }>();
  function group(category: string) {
    let entry = groups.get(category);
    if (!entry) {
      entry = { subs: new Set(), rows: [] };
      groups.set(category, entry);
    }
    return entry;
  }
  for (const category of categories) group(category);
  for (const [category, subs] of Object.entries(subcategories)) {
    for (const sub of subs) group(category).subs.add(sub);
  }
  const rows = [...records].sort((a, b) => (b.tanggal || '').localeCompare(a.tanggal || '')).map(record => {
    const category = record.kategori?.trim() || 'Tanpa Kategori';
    const sub = record.subKategori?.trim();
    const entry = group(category);
    if (sub) entry.subs.add(sub);
    const row = toRow({ ...record, kategori: category, subKategori: sub });
    entry.rows.push(row);
    return row;
  });

  function append(name: string, header: Row, data: Row[], columnWidths: number[]) {
    const sheet = utils.aoa_to_sheet([header, ...data]);
    sheet['!cols'] = columnWidths.map(wch => ({ wch }));
    if (sheet['!ref']) sheet['!autofilter'] = { ref: sheet['!ref'] };
    utils.book_append_sheet(workbook, sheet, name);
  }

  append('Semua Transaksi', headers, rows, widths);
  const catalog: Row[] = [];
  const usedNames = new Set(['semua transaksi', 'daftar kategori', 'history']);
  for (const [category, { subs, rows: categoryRows }] of groups) {
    const base = category.replace(/[\\/?*\[\]:\x00-\x1f]/g, '-').replace(/^'+|'+$/g, '').trim() || 'Kategori';
    let name = base.slice(0, 31).replace(/'+$/, '');
    for (let n = 2; usedNames.has(name.toLowerCase()); n++) {
      const suffix = ` (${n})`;
      name = base.slice(0, 31 - suffix.length) + suffix;
    }
    usedNames.add(name.toLowerCase());
    append(name, headers, categoryRows, widths);
    for (const sub of subs.size ? subs : ['']) catalog.push([category, sub, name]);
  }
  append('Daftar Kategori', ['Kategori', 'Subkategori', 'Sheet Transaksi'], catalog, [36, 36, 34]);
  workbook.SheetNames.splice(1, 0, workbook.SheetNames.pop()!);
  return workbook;
}

export function buildOpexWorkbook(records: readonly Opex[], categories: readonly string[], subcategories: Record<string, string[]>) {
  return buildWorkbook(records, categories, subcategories,
    ['Tanggal', 'Nama Item', 'Kategori', 'Subkategori', 'Supplier', 'Qty', 'Satuan', 'Harga Satuan (Rp)', 'Total (Rp)'],
    [14, 32, 32, 24, 28, 10, 12, 20, 20],
    p => [p.tanggal, p.namaItem, p.kategori, p.subKategori || '', p.supplierNama, p.qty, p.satuan, p.hargaSatuan, p.total]);
}

export function buildBiayaWorkbook(records: readonly Biaya[], categories: readonly string[]) {
  return buildWorkbook(records, categories, {},
    ['Tanggal', 'Deskripsi', 'Kategori', 'Jumlah (Rp)', 'Pencatatan'],
    [14, 42, 36, 20, 22],
    b => [b.tanggal, b.deskripsi, b.kategori, b.jumlah, b.nonTunai ? 'Non-tunai (akrual)' : 'Tunai']);
}
