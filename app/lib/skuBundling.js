/**
 * skuBundling.js — perhitungan SKU Bundling: SKU BARU dari gabungan SKU komponen.
 *
 * Berbeda dengan SKU Varian (skuVarian.js) yang mengedit SKU existing:
 *   - Bundling MEMBUAT SKU baru dari beberapa SKU komponen existing.
 *   - Kode SKU digenerate otomatis: 'BNDL-' + kode tiap komponen digabung '+'.
 *     Contoh: komponen DYT-003, MUYA-049, AO-4-B
 *           → BNDL-DYT-003+MUYA-049+AO-4-B
 *   - Komponen penyusun murni SKU master (HPP dari harga_beli_baru masing-masing).
 *
 * Reuse rumus inti dari skuVarian.js agar konsisten:
 *   - HPP     : hitungHppVarian (mendukung grup sku/bahan_manual/jasa/packaging)
 *   - Hash    : hashKomponenVarian
 *   - Harga MP: rekomendasiSemuaTokoVarian (fee, pajak, operasional, target margin)
 *
 * Fungsi murni: tanpa akses DB/network, sehingga bisa diuji unit penuh.
 */
'use strict';

const {
  hitungHppVarian, hashKomponenVarian, rekomendasiSemuaTokoVarian, rupiah, PEMISAH,
} = require('./skuVarian');

/** Prefix kode SKU Bundling. */
const PREFIX_BUNDLING = 'BNDL-';

/**
 * Susun kode SKU Bundling dari daftar kode SKU komponen.
 * "DYT-003", "MUYA-049", "AO-4-B" → "BNDL-DYT-003+MUYA-049+AO-4-B"
 *
 * @param {string[]} daftarKode
 * @returns {string}
 */
function susunSkuBundling(daftarKode) {
  const list = Array.isArray(daftarKode) ? daftarKode : [];
  const isi = list
    .map(k => String(k || '').trim())
    .filter(Boolean)
    .join(PEMISAH);
  return isi ? PREFIX_BUNDLING + isi : '';
}

/**
 * Pecah kode SKU Bundling kembali menjadi daftar kode komponen (tanpa prefix).
 * "BNDL-DYT-003+MUYA-049" → ["DYT-003", "MUYA-049"]
 *
 * @param {string} sku
 * @returns {string[]}
 */
function parseKodeBundling(sku) {
  let s = String(sku || '').trim();
  if (s.toUpperCase().startsWith(PREFIX_BUNDLING.toUpperCase())) {
    s = s.slice(PREFIX_BUNDLING.length);
  }
  if (!s) return [];
  return s.split(PEMISAH).map(k => k.trim()).filter(Boolean);
}

/** TRUE bila kode SKU berbentuk SKU Bundling (diawali prefix 'BNDL-'). */
function adalahSkuBundling(sku) {
  return String(sku || '').trim().toUpperCase().startsWith(PREFIX_BUNDLING.toUpperCase());
}

/**
 * Normalisasi komponen bundling: hanya SKU komponen (sku) yang dipakai.
 * Baris non-sku (packaging/jasa/bahan_manual) diabaikan untuk bundling sederhana.
 *
 * @param {Array} komponen
 * @returns {Array<{ tipe:'sku', komponenSkuId:string|null, nama:string, qty:number, hargaSatuan:number }>}
 */
function komponenBundlingSaja(komponen) {
  const list = Array.isArray(komponen) ? komponen : [];
  return list
    .filter(k => {
      const t = String(k?.tipe || '').toLowerCase();
      return t === 'sku' || t === 'bahan_master';
    })
    .map(k => ({
      tipe: 'sku',
      komponenSkuId: k?.komponenSkuId ?? k?.komponen_sku_id ?? null,
      nama: String(k?.namaBebas ?? k?.nama_bebas ?? k?.nama ?? '').trim(),
      qty: Math.max(0, Number(k?.qty) || 0),
      hargaSatuan: Math.max(0, Number(k?.hargaSatuan ?? k?.harga_satuan) || 0),
    }));
}

/**
 * Hitung HPP Bundling (murni dari komponen SKU penyusun).
 *
 * @param {Array} komponen
 * @returns {object} hasil hitungHppVarian
 */
function hitungHppBundling(komponen) {
  return hitungHppVarian(komponenBundlingSaja(komponen));
}

/**
 * Hash komponen bundling — untuk deteksi perubahan HPP bahan.
 *
 * @param {Array} komponen
 * @returns {string}
 */
function hashBundling(komponen) {
  return hashKomponenVarian(komponenBundlingSaja(komponen));
}

/**
 * Validasi kode bundling unik & format.
 * `terpakai` = fungsi yang mengembalikan true bila kode sudah dipakai.
 *
 * @param {string} sku
 * @param {(calon:string)=>boolean} terpakai
 * @returns {{ valid:boolean, alasan:string[] }}
 */
function validasiKodeBundling(sku, terpakai) {
  const alasan = [];
  const s = String(sku || '').trim();
  if (!s) return { valid: false, alasan: ['Kode SKU bundling kosong — pilih minimal 2 SKU komponen.'] };
  if (!adalahSkuBundling(s)) alasan.push("Kode harus diawali 'BNDL-'.");
  const komponen = parseKodeBundling(s);
  if (komponen.length < 2) alasan.push('Bundling butuh minimal 2 SKU komponen.');
  if (typeof terpakai === 'function' && terpakai(s)) alasan.push(`Kode "${s}" sudah dipakai SKU lain.`);
  return { valid: alasan.length === 0, alasan: [...new Set(alasan)] };
}

module.exports = {
  PREFIX_BUNDLING,
  susunSkuBundling,
  parseKodeBundling,
  adalahSkuBundling,
  komponenBundlingSaja,
  hitungHppBundling,
  hashBundling,
  validasiKodeBundling,
  // Re-export agar UI cukup import satu tempat.
  rekomendasiSemuaTokoVarian,
  rupiah,
};
