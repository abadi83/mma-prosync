/**
 * skuMpProductImport.js — parser upload produk marketplace per toko.
 *
 * Mengubah baris Excel/CSV produk marketplace menjadi kandidat listing SKU.
 * Fungsi murni: tidak menyentuh DB/network, sehingga bisa diuji unit penuh.
 */
'use strict';

/** Alias header -> field internal. Urutan penting: yang lebih spesifik dulu.
 *  CATATAN: 'sku' harus dicoba SEBELUM 'kode produk' — pada file Shopee/TikTok,
 *  kolom "Kode Produk" adalah ID marketplace (mis. 58118297790), sedangkan
 *  kolom "SKU" berisi SKU internal (mis. 200973).
 *
 *  TikTok memakai nama kolom ber-underscore (product_name, seller_sku, sku_id)
 *  dan punya kolom jebakan `sku_action` yang TIDAK boleh dianggap SKU. */
const ALIAS = {
  skuIndukMp: ['sku induk', 'parent sku', 'induk sku', 'sku parent', 'parent'],
  // seller_sku = SKU internal penjual (paling diutamakan), baru sku_id marketplace.
  skuMp: ['seller sku', 'seller_sku', 'sku marketplace', 'sku mp', 'variation sku',
          'sku', 'sku varian', 'kode variasi', 'kode produk', 'sku id', 'product id', 'variation id'],
  namaMp: ['nama produk', 'nama barang', 'judul produk', 'nama variasi', 'variasi', 'nama', 'title', 'product name'],
  hargaReal: ['harga setelah diskon', 'harga jual', 'harga tayang', 'harga', 'price', 'harga asli'],
  diskon: ['diskon', 'potongan', 'discount'],
  stok: ['stok tersedia', 'stok', 'stock', 'quantity', 'qty'],
  status: ['status produk', 'product status', 'status'],
  urlProduk: ['link produk', 'url produk', 'tautan', 'url', 'link'],
};

/** Kolom yang MIRIP 'sku' tapi bukan SKU — harus diabaikan. */
const ABAIKAN_HEADER = /^(sku action|sku_action|sku status|sku price|sku stock|aktion)$/i;

/**
 * Normalisasi nama header:
 *  - lower case, spasi rapat
 *  - underscore & tanda hubung jadi spasi  ("product_name" -> "product name")
 *  - buang karakter non-alfanumerik di tepi
 * Ini membuat header TikTok (underscore) & Shopee (spasi) sama-sama dikenali.
 */
const norm = (v) => String(v ?? '')
  .trim()
  .toLowerCase()
  .replace(/[_\-]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

/** Pisahkan digit dari teks harga ("Rp 175.000" -> 175000, "1,5jt" -> 1500000). */
function toNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const raw = String(v ?? '').trim();
  if (!raw) return 0;
  const lower = raw.toLowerCase();

  // "1,5jt" / "2 jt" / "1.5m" -> kalikan 1 juta
  const juta = lower.match(/^([\d.,]+)\s*(jt|juta|m)\b/);
  if (juta) return Math.round(toNumber(juta[1]) * 1_000_000);

  const cleaned = raw.replace(/[^\d.,-]/g, '');
  if (!cleaned) return 0;

  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');

  let normalized;
  if (hasComma && hasDot) {
    // Format Indonesia "1.234.567,89" -> koma desimal, titik ribuan.
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (hasComma) {
    // Koma bisa ribuan (1,234,567) atau desimal (1,5).
    const parts = cleaned.split(',');
    const komaDesimal = parts.length === 2 && parts[1].length <= 2;
    normalized = komaDesimal ? cleaned.replace(',', '.') : cleaned.replace(/,/g, '');
  } else if (hasDot) {
    // Titik bisa ribuan (175.000) atau desimal (175.5).
    const parts = cleaned.split('.');
    const titikDesimal = parts.length === 2 && parts[1].length <= 2 && parts[1].length > 0;
    normalized = titikDesimal ? cleaned : cleaned.replace(/\./g, '');
  } else {
    normalized = cleaned;
  }

  const n = Number(normalized);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Normalisasi nilai status. TikTok menulis "Aktif(1)" / "Nonaktif(0)",
 * Shopee menulis "Aktif" / "Tidak Aktif" — buang kurung & angka dulu.
 * Perhatian: nilai murni angka "0" berarti nonaktif, bukan kosong.
 */
const isTrueStatus = (v) => {
  const raw = String(v ?? '').trim();
  if (!raw) return true;                     // sel benar-benar kosong = anggap tayang
  if (/^0$/.test(raw)) return false;         // "0" = nonaktif
  const s = raw.toLowerCase().replace(/[()0-9]/g, '').trim();
  if (!s) return true;                       // mis. "(1)" saja -> anggap tayang
  if (/^(non\s*aktif|tidak\s*aktif|nonactive|inactive|draft|arsip|archived|deleted|dihapus|ditutup)$/.test(s)) return false;
  return /^(aktif|tayang|live|active|publish|published|ya|yes)$/.test(s);
};

/**
 * Petakan header baris pertama ke indeks kolom internal.
 * @returns {object} { skuMp?:number, namaMp?:number, hargaReal?:number, ... }
 */
function mapHeader(headerRow) {
  const raw = (headerRow || []).map(norm);
  // Tandai kolom jebakan (sku_action dsb) agar tidak pernah dipakai sebagai SKU.
  const headers = raw.map(h => (ABAIKAN_HEADER.test(h) ? '' : h));
  const map = {};
  const dipakai = new Set();

  for (const [field, aliases] of Object.entries(ALIAS)) {
    for (const alias of aliases) {
      const idx = headers.findIndex((h, i) => !dipakai.has(i) && h !== '' && h === alias);
      if (idx !== -1) { map[field] = idx; dipakai.add(idx); break; }
    }
    if (map[field] === undefined) {
      for (const alias of aliases) {
        const idx = headers.findIndex((h, i) => !dipakai.has(i) && h !== '' && h.includes(alias));
        if (idx !== -1) { map[field] = idx; dipakai.add(idx); break; }
      }
    }
  }
  return map;
}

/**
 * Cari baris header sebenarnya. File Shopee/TikTok sering punya beberapa baris
 * metadata di atas (mis. "sales_info", petunjuk format) sebelum header asli.
 * Baris header = baris pertama yang mengandung kolom SKU DAN kolom harga.
 *
 * @param {string[][]} rows
 * @param {number} maxCari  batas baris yang diperiksa (default 10)
 * @returns {number} indeks baris header, atau -1 bila tidak ditemukan
 */
function cariBarisHeader(rows, maxCari = 10) {
  const list = Array.isArray(rows) ? rows : [];
  const batas = Math.min(list.length, maxCari);
  for (let i = 0; i < batas; i++) {
    const map = mapHeader(list[i]);
    if (map.skuMp !== undefined && map.hargaReal !== undefined) return i;
  }
  return -1;
}

/**
 * Parse baris spreadsheet menjadi kandidat listing.
 *
 * @param {string[][]} rows  baris mentah; header dideteksi otomatis (maks. 10 baris pertama)
 * @param {object} [opts]    { feePersen, feeNominal, feeLain } dari setelan toko
 * @returns {{ items:Array, dilewati:number, header:object, error?:string, barisHeader?:number }}
 */
function parseProductRows(rows, opts = {}) {
  const list = Array.isArray(rows) ? rows : [];
  if (list.length < 2) return { items: [], dilewati: 0, header: {} };

  const idxHeader = cariBarisHeader(list);
  if (idxHeader === -1) {
    const coba = mapHeader(list[0]);
    return { items: [], dilewati: 0, header: coba, error: 'Baris header (SKU + Harga) tidak ditemukan.' };
  }

  const header = mapHeader(list[idxHeader]);
  const items = [];
  let dilewati = 0;
  const seen = new Set();

  for (let i = idxHeader + 1; i < list.length; i++) {
    const row = list[i] || [];
    const skuMp = String(row[header.skuMp] ?? '').trim();
    // Fallback: bila kolom SKU kosong, pakai SKU Induk (mis. baris induk pada file Shopee).
    const skuIndukMp = header.skuIndukMp !== undefined ? String(row[header.skuIndukMp] ?? '').trim() : '';
    const skuEfektif = skuMp || skuIndukMp;
    const hargaReal = toNumber(row[header.hargaReal]);

    if (!skuEfektif || hargaReal <= 0) { dilewati++; continue; }
    const key = skuEfektif.toUpperCase();
    if (seen.has(key)) { dilewati++; continue; } // baris ganda dalam satu file
    seen.add(key);

    const statusRaw = header.status !== undefined ? row[header.status] : '';
    const adaStatus = String(statusRaw ?? '').trim() !== '';

    items.push({
      skuMp: skuEfektif,
      skuIndukMp: skuIndukMp && skuIndukMp.toUpperCase() !== key ? skuIndukMp : '',
      namaMp: header.namaMp !== undefined ? String(row[header.namaMp] ?? '').trim() : '',
      hargaReal,
      diskon: header.diskon !== undefined ? toNumber(row[header.diskon]) : 0,
      stok: header.stok !== undefined ? toNumber(row[header.stok]) : 0,
      urlProduk: header.urlProduk !== undefined ? String(row[header.urlProduk] ?? '').trim() : '',
      tayang: adaStatus ? isTrueStatus(statusRaw) : true,
      feePersen: Number(opts.feePersen) || 0,
      feeNominal: Number(opts.feeNominal) || 0,
      feeLain: Number(opts.feeLain) || 0,
      baris: i + 1,
    });
  }

  return { items, dilewati, header, barisHeader: idxHeader + 1 };
}

/**
 * Cocokkan kandidat listing ke master SKU.
 * Urutan: SKU persis -> Kode Supplier Varian -> SKU Induk (relasi varian).
 *
 * @param {Array} items     hasil parseProductRows
 * @param {Array} masters   [{ id, sku, kodeSupplierVarian, parentSku }]
 * @returns {{ cocok:Array, tidakCocok:Array }}
 */
function cocokkanSku(items, masters) {
  const bySku = new Map();
  const byVarian = new Map();
  for (const m of Array.isArray(masters) ? masters : []) {
    if (m && m.sku) bySku.set(String(m.sku).trim().toUpperCase(), m);
    if (m && m.kodeSupplierVarian) byVarian.set(String(m.kodeSupplierVarian).trim().toUpperCase(), m);
  }

  const cocok = [];
  const tidakCocok = [];

  for (const item of Array.isArray(items) ? items : []) {
    const key = String(item.skuMp || '').trim().toUpperCase();
    const indukKey = String(item.skuIndukMp || '').trim().toUpperCase();

    let master = bySku.get(key) || byVarian.get(key);
    let via = bySku.has(key) ? 'sku' : (byVarian.has(key) ? 'kode-varian' : '');

    // Fallback: SKU marketplace tidak ada di master, tapi punya SKU Induk
    // yang ada di master -> catat sebagai listing varian dari induk tersebut.
    if (!master && indukKey) {
      master = bySku.get(indukKey) || byVarian.get(indukKey);
      if (master) via = 'sku-induk';
    }

    if (master) {
      cocok.push({ ...item, skuId: master.id, skuMaster: master.sku, via });
    } else {
      tidakCocok.push(item);
    }
  }

  return { cocok, tidakCocok };
}

module.exports = { parseProductRows, cocokkanSku, mapHeader, cariBarisHeader, toNumber, isTrueStatus };

