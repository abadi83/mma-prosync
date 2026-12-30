import { query } from '@/lib/db';
import { getMarketplaceToko } from './marketplaceTokoService';
import { upsertListing, tandaiHilang } from './skuTokoListingService';
import { parseProductRows, cocokkanSku } from '@/app/lib/skuMpProductImport';
import { hitungListing } from '@/app/lib/skuTokoListing';
import { simpanTidakCocok, hapusSudahCocok } from './skuMpTidakCocokService';
import { catatUpload } from './skuMpUploadLogService';

const DEFAULT_TOKO = process.env.DEFAULT_TOKO_ID || 'a0a0a0a0-0000-0000-0000-000000000001';

export interface ImportResult {
  tokoMpId: string;
  tokoNama: string;
  marketplace: string;
  feePersen: number;
  totalBaris: number;
  dilewati: number;
  cocok: number;
  tidakCocok: number;
  tersimpan: number;
  gagal: number;
  dilewatiVarian: number;
  barisHeader?: number;
  viaInduk: number;
  /** SKU yang labanya minus (rugi) — maks 50, untuk peringatan. */
  rugi: Array<{ skuMp: string; namaMp: string; hargaReal: number; laba: number }>;
  /** SKU tanpa HPP — laba tidak bisa dihitung. */
  tanpaHpp: number;
  /** Jumlah SKU tidak cocok yang disimpan ke daftar tindak lanjut. */
  tersimpanTidakCocok: number;
  /** Jumlah listing lama yang ditandai tidak tayang (tidak ada di file terbaru). */
  ditandaiHilang: number;
  detailTidakCocok: Array<{ skuMp: string; namaMp: string; hargaReal: number }>;
  pesan: string[];
}

/**
 * Impor produk marketplace untuk satu toko.
 *
 * Alur:
 *   1. Validasi toko marketplace milik user + ambil setelan fee.
 *   2. Parse baris spreadsheet (header fleksibel).
 *   3. Cocokkan SKU ke master (SKU persis -> kode supplier varian).
 *   4. Upsert ke sku_toko_listing memakai fee toko + HPP SKU terkini.
 *
 * Idempoten: aman diunggah berulang (unique per sku_id + toko_mp_id).
 *
 * @param rows       baris mentah spreadsheet (baris 0 = header)
 * @param tokoMpId   id marketplace_toko tujuan
 * @param tokoId     id pemilik (default: DEFAULT_TOKO)
 * @param opsi       { namaFile, oleh } untuk riwayat upload
 */
export async function importProdukMarketplace(
  rows: string[][],
  tokoMpId: string,
  tokoId?: string,
  opsi: { namaFile?: string; oleh?: string } = {}
): Promise<ImportResult> {
  const owner = tokoId || DEFAULT_TOKO;

  const daftarToko = await getMarketplaceToko(owner);
  const toko = daftarToko.find(t => t.id === tokoMpId);
  if (!toko) throw new Error('Toko marketplace tidak ditemukan.');

  const parse = parseProductRows(rows, {
    feePersen: (toko.persenFee || 0) + (toko.feeLain || 0),
    feeNominal: toko.feeNominal || 0,
  });
  if (parse.error) throw new Error(parse.error);

  // Master SKU + HPP untuk pencocokan & perhitungan laba.
  const { rows: masterRows } = await query(
    'SELECT id, sku, kode_supplier_varian, harga_beli_baru, parent_sku FROM sku_master WHERE toko_id = $1',
    [owner]
  );
  const masters = masterRows.map(r => ({
    id: r.id,
    sku: r.sku,
    kodeSupplierVarian: r.kode_supplier_varian || '',
    parentSku: r.parent_sku || '',
    hpp: Number(r.harga_beli_baru || 0),
  }));

  const { cocok, tidakCocok } = cocokkanSku(parse.items, masters);
  const hppById = new Map(masters.map(m => [m.id, m.hpp]));

  // Bila beberapa baris marketplace memetakan ke SKU master yang sama (mis. varian
  // berbagi stok yang cocok lewat SKU Induk), hanya satu yang boleh menimpa listing.
  // Aturan: prioritas cocok-langsung (sku/kode-varian) DI ATAS fallback sku-induk,
  // lalu harga tertinggi. Mencegah baris varian menimpa harga induk.
  const prioritas = (via?: string) => (via === 'sku-induk' ? 0 : 1);
  const bestMatch = new Map<string, typeof cocok[number]>();
  for (const item of cocok) {
    const lama = bestMatch.get(item.skuId);
    if (!lama) { bestMatch.set(item.skuId, item); continue; }
    const pBaru = prioritas(item.via);
    const pLama = prioritas(lama.via);
    if (pBaru > pLama || (pBaru === pLama && item.hargaReal > lama.hargaReal)) {
      bestMatch.set(item.skuId, item);
    }
  }
  const akanSimpan = [...bestMatch.values()];
  const dilewatiVarian = cocok.length - akanSimpan.length;

  let tersimpan = 0;
  let gagal = 0;
  let tanpaHpp = 0;
  const rugi: Array<{ skuMp: string; namaMp: string; hargaReal: number; laba: number }> = [];
  const pesan: string[] = [];

  for (const item of akanSimpan) {
    const hppItem = hppById.get(item.skuId) || 0;
    if (hppItem <= 0) tanpaHpp++;
    // Hitung dulu (tanpa DB) untuk mendeteksi rugi sebelum disimpan.
    const hitungAwal = hitungListing({
      hargaReal: item.hargaReal,
      diskon: item.diskon || 0,
      feePersen: (toko.persenFee || 0) + (toko.feeLain || 0),
      feeNominal: toko.feeNominal || 0,
      hpp: hppItem,
      targetMargin: toko.targetMargin || 0,
      pajakPersen: toko.pajakPersen || 0,
      operasionalPersen: toko.operasionalPersen || 0,
    });
    if (typeof hitungAwal.laba === 'number' && hitungAwal.laba < 0 && rugi.length < 50) {
      rugi.push({
        skuMp: item.skuMp,
        namaMp: item.namaMp || '',
        hargaReal: item.hargaReal,
        laba: Math.round(hitungAwal.laba),
      });
    }
    try {
      await upsertListing(
        {
          skuId: item.skuId,
          tokoMpId,
          skuMp: item.skuMp,
          skuIndukMp: item.skuIndukMp,
          namaMp: item.namaMp,
          urlProduk: item.urlProduk,
          hargaReal: item.hargaReal,
          diskon: item.diskon,
          feePersen: (toko.persenFee || 0) + (toko.feeLain || 0),
          feeNominal: toko.feeNominal || 0,
          targetMargin: toko.targetMargin || 0,
          pajakPersen: toko.pajakPersen || 0,
          operasionalPersen: toko.operasionalPersen || 0,
          hpp: hppById.get(item.skuId) || 0,
          tayang: item.tayang,
          sumber: 'upload',
        },
        owner
      );
      tersimpan++;
    } catch (err: any) {
      gagal++;
      pesan.push(`Gagal simpan ${item.skuMp}: ${err?.message || err}`);
    }
  }

  // Simpan SKU yang tidak cocok agar bisa ditindaklanjuti di Master SKU.
  let tersimpanTidakCocok = 0;
  try {
    tersimpanTidakCocok = await simpanTidakCocok(
      tidakCocok.map(i => ({
        skuMp: i.skuMp,
        skuIndukMp: i.skuIndukMp,
        namaMp: i.namaMp,
        hargaReal: i.hargaReal,
        stok: i.stok,
        urlProduk: i.urlProduk,
        tayang: i.tayang,
      })),
      tokoMpId,
      owner
    );
    // Bersihkan dari daftar tidak-cocok bila SKU-nya kini sudah ada di master.
    await hapusSudahCocok(cocok.map(c => c.skuMp), tokoMpId, owner);
  } catch (err: any) {
    pesan.push(`Gagal menyimpan daftar SKU tidak cocok: ${err?.message || err}`);
  }

  // Tandai listing lama yang TIDAK muncul di file ini sebagai tidak tayang.
  // Produk nonaktif di marketplace tidak selalu ada di file export, jadi tanpa
  // langkah ini statusnya akan tertinggal "tayang" selamanya.
  let ditandaiHilang = 0;
  try {
    const hasilHilang = await tandaiHilang(parse.items.map(i => i.skuMp), tokoMpId, owner);
    ditandaiHilang = hasilHilang.ditandai;
    if (hasilHilang.dibatalkan && hasilHilang.alasan) {
      pesan.push(hasilHilang.alasan);
    }
  } catch (err: any) {
    pesan.push(`Gagal menandai produk hilang: ${err?.message || err}`);
  }

  const hasil: ImportResult = {
    tokoMpId,
    tokoNama: toko.nama,
    marketplace: toko.marketplace,
    feePersen: toko.persenFee || 0,
    totalBaris: parse.items.length + parse.dilewati,
    dilewati: parse.dilewati,
    cocok: cocok.length,
    tidakCocok: tidakCocok.length,
    tersimpan,
    gagal,
    dilewatiVarian,
    barisHeader: parse.barisHeader,
    viaInduk: cocok.filter(c => c.via === 'sku-induk').length,
    rugi,
    tanpaHpp,
    tersimpanTidakCocok,
    ditandaiHilang,
    detailTidakCocok: tidakCocok.slice(0, 50).map(i => ({ skuMp: i.skuMp, namaMp: i.namaMp, hargaReal: i.hargaReal })),
    pesan,
  };

  // Catat riwayat upload (tidak boleh menggagalkan hasil impor).
  try {
    await catatUpload(
      {
        tokoMpId,
        marketplace: toko.marketplace,
        tokoNama: toko.nama,
        namaFile: opsi.namaFile,
        totalBaris: hasil.totalBaris,
        cocok: hasil.cocok,
        tersimpan: hasil.tersimpan,
        tidakCocok: hasil.tidakCocok,
        tersimpanTidakCocok: hasil.tersimpanTidakCocok,
        dilewati: hasil.dilewati,
        gagal: hasil.gagal,
        viaInduk: hasil.viaInduk,
        dilewatiVarian: hasil.dilewatiVarian,
        rugi: hasil.rugi.length,
        tanpaHpp: hasil.tanpaHpp,
        barisHeader: hasil.barisHeader,
        feePersen: (toko.persenFee || 0) + (toko.feeLain || 0),
        feeNominal: toko.feeNominal || 0,
        pajakPersen: toko.pajakPersen || 0,
        operasionalPersen: toko.operasionalPersen || 0,
        targetMargin: toko.targetMargin || 0,
        oleh: opsi.oleh,
      },
      owner
    );
  } catch (err: any) {
    pesan.push(`Gagal mencatat riwayat upload: ${err?.message || err}`);
  }

  return hasil;
}
