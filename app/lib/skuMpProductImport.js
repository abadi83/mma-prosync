/**
 * skuMpProductImport.js — parser upload produk marketplace per toko.
 *
 * Mengubah baris Excel/CSV produk marketplace menjadi kandidat listing SKU.
 * Fungsi murni: tidak menyentuh DB/network, sehingga bisa diuji unit penuh.
 */
'use strict';

/** Alias header -> field internal. Urutan penting: yang lebih spesifik dulu. */
const ALIAS = {
  skuMp: ['sku marketplace', 'sku mp', 'kode produk', 'sku', 'seller sku', 'variation id', 'product id'],
  namaMp: ['nama produk', 'nama barang', 'judul produk', 'nama', 'title', 'product name'],
  hargaReal: ['harga setelah diskon', 'harga jual', 'harga tayang', 'harga', 'price', 'harga asli'],
  diskon: ['diskon', 'potongan', 'discount'],
  stok: ['stok tersedia', 'stok', 'stock', 'quantity', 'qty'],
  status: ['status produk', 'status', 'product status'],
  urlProduk: ['link produk', 'url produk', 'tautan', 'url', 'link'],
};

const norm = (v) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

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

const isTrueStatus = (v) => /^(aktif|tayang|live|active|publish|published|1|ya|yes)$/i.test(String(v ?? '').trim());

/**
 * Petakan header baris pertama ke indeks kolom internal.
 * @returns {object} { skuMp?:number, namaMp?:number, hargaReal?:number, ... }
 */
function mapHeader(headerRow) {
  const headers = (headerRow || []).map(norm);
  const map = {};
  const dipakai = new Set();

  for (const [field, aliases] of Object.entries(ALIAS)) {
    for (const alias of aliases) {
      const idx = headers.findIndex((h, i) => !dipakai.has(i) && h === alias);
      if (idx !== -1) { map[field] = idx; dipakai.add(idx); break; }
    }
    if (map[field] === undefined) {
      for (const alias of aliases) {
        const idx = headers.findIndex((h, i) => !dipakai.has(i) && h.includes(alias));
        if (idx !== -1) { map[field] = idx; dipakai.add(idx); break; }
      }
    }
  }
  return map;
}

/**
 * Parse baris spreadsheet menjadi kandidat listing.
 *
 * @param {string[][]} rows  baris mentah; baris pertama = header
 * @param {object} [opts]    { feePersen, feeNominal, feeLain } dari setelan toko
 * @returns {{ items:Array, dilewati:number, header:object, error?:string }}
 */
function parseProductRows(rows, opts = {}) {
  const list = Array.isArray(rows) ? rows : [];
  if (list.length < 2) return { items: [], dilewati: 0, header: {} };

  const header = mapHeader(list[0]);
  if (header.skuMp === undefined) return { items: [], dilewati: 0, header, error: 'Kolom SKU tidak ditemukan.' };
  if (header.hargaReal === undefined) return { items: [], dilewati: 0, header, error: 'Kolom harga tidak ditemukan.' };

  const items = [];
  let dilewati = 0;
  const seen = new Set();

  for (let i = 1; i < list.length; i++) {
    const row = list[i] || [];
    const skuMp = String(row[header.skuMp] ?? '').trim();
    const hargaReal = toNumber(row[header.hargaReal]);

    if (!skuMp || hargaReal <= 0) { dilewati++; continue; }
    const key = skuMp.toUpperCase();
    if (seen.has(key)) { dilewati++; continue; } // baris ganda dalam satu file
    seen.add(key);

    const statusRaw = header.status !== undefined ? row[header.status] : '';
    const adaStatus = String(statusRaw ?? '').trim() !== '';

    items.push({
      skuMp,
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

  return { items, dilewati, header };
}

/**
 * Cocokkan kandidat listing ke master SKU.
 * Urutan: SKU persis (case-insensitive) -> Kode Supplier Varian.
 *
 * @param {Array} items     hasil parseProductRows
 * @param {Array} masters   [{ id, sku, kodeSupplierVarian }]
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
    const master = bySku.get(key) || byVarian.get(key);
    if (master) {
      cocok.push({ ...item, skuId: master.id, skuMaster: master.sku, via: bySku.has(key) ? 'sku' : 'kode-varian' });
    } else {
      tidakCocok.push(item);
    }
  }

  return { cocok, tidakCocok };
}

module.exports = { parseProductRows, cocokkanSku, mapHeader, toNumber, isTrueStatus };

