import { CFB, utils, write } from 'xlsx';

interface ArchiveLine {
  id: string; noPO: string; tanggal: string; supplierId: string; supplierNama: string;
  sku: string; namaSku: string; qty: number; hargaBeli: number; total: number;
  metodeBayar: string; dibayar: number; sisaTagihan: number; jatuhTempo: string; lunas: boolean;
  fotoBase64?: string; fotoBase64List?: string[];
}

const extensions: Record<string, string> = { jpeg: 'jpg', jpg: 'jpg', png: 'png', webp: 'webp', gif: 'gif', bmp: 'bmp', avif: 'avif' };

export function buildInvoiceArchiveZip(purchases: readonly ArchiveLine[]): ArrayBuffer {
  const grouped = new Map<string, ArchiveLine[]>();
  for (const line of purchases) {
    const key = JSON.stringify([line.noPO, line.tanggal]);
    const group = grouped.get(key);
    if (group) group.push(line);
    else grouped.set(key, [line]);
  }

  const zip = CFB.utils.cfb_new();
  const archive: (string | number)[][] = [['ID Arsip', 'No. PO', 'Tanggal PO', 'ID Supplier', 'Supplier', 'Jumlah Item', 'Total (Rp)', 'Jumlah Foto']];
  const details: (string | number | boolean)[][] = [['ID Arsip', 'No. PO', 'Tanggal PO', 'ID Item', 'SKU', 'Nama Produk', 'Qty', 'Harga Beli (Rp)', 'Subtotal (Rp)', 'Metode Bayar', 'Dibayar (Rp)', 'Sisa Tagihan (Rp)', 'Jatuh Tempo', 'Lunas']];
  const photos: (string | number)[][] = [['ID Arsip', 'No. PO', 'Tanggal PO', 'Urutan', 'Path Foto']];
  let count = 0;
  for (const lines of grouped.values()) {
    const po = lines[0];
    const archiveId = `PO-${String(++count).padStart(6, '0')}`;
    const key = [archiveId, po.noPO, po.tanggal];
    const images = new Set<string>();
    let total = 0;
    for (const line of lines) {
      total += line.total;
      details.push([...key, line.id, line.sku, line.namaSku, line.qty, line.hargaBeli, line.total, line.metodeBayar, line.dibayar, line.sisaTagihan, line.jatuhTempo, line.lunas]);
      for (const image of [...(line.fotoBase64List ?? []), line.fotoBase64]) if (image) images.add(image);
    }
    let order = 0;
    for (const image of images) {
      const match = /^data:image\/([a-z0-9]+);base64,([a-z0-9+/=\s]+)$/i.exec(image);
      const ext = match && extensions[match[1].toLowerCase()];
      if (!match || !ext) throw new Error(`Format foto tidak didukung pada PO ${po.noPO} (${po.tanggal}).`);
      let bytes: Uint8Array;
      try {
        bytes = Uint8Array.from(atob(match[2]), ch => ch.charCodeAt(0));
      } catch {
        throw new Error(`Foto tidak dapat dibaca pada PO ${po.noPO} (${po.tanggal}).`);
      }
      const path = `foto/${archiveId}/foto-${++order}.${ext}`;
      CFB.utils.cfb_add(zip, path, bytes, { unsafe: true });
      photos.push([...key, order, path]);
    }
    archive.push([...key, po.supplierId, po.supplierNama, lines.length, total, order]);
  }
  const workbook = utils.book_new();
  utils.book_append_sheet(workbook, utils.aoa_to_sheet(archive), 'Invoice');
  utils.book_append_sheet(workbook, utils.aoa_to_sheet(details), 'Item PO');
  utils.book_append_sheet(workbook, utils.aoa_to_sheet(photos), 'Foto');
  CFB.utils.cfb_add(zip, 'Arsip-Invoice.xlsx', new Uint8Array(write(workbook, { bookType: 'xlsx', type: 'array', compression: true })), { unsafe: true });
  return Uint8Array.from(CFB.write(zip, { fileType: 'zip', type: 'array' })).buffer;
}
