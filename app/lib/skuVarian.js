/**
 * skuVarian.js — perhitungan SKU Varian: gabungan beberapa SKU komponen.
 *
 * SKU Varian adalah SKU yang terbentuk dari beberapa SKU penyusun, mis.
 *   DYT-003+MUYA-049+AO-4-B
 * yang berarti = SKU DYT-003 + SKU MUYA-049 + SKU AO-4-B.
 *
 * Bedanya dengan SKU Produksi (skuProduksi.js):
 *   - Komponen penyusun bisa berupa SKU MASTER mana pun (induk ATAU SKU Produksi),
 *     jadi HPP diambil dari `harga_beli_baru` masing-masing SKU.
 *   - Ditambah grup PACKAGING (kardus, lakban, bubble wrap) sebagai biaya tersendiri.
 *   - Hasil akhirnya: PERBANDINGAN harga jual LAMA vs BARU per toko marketplace,
 *     lengkap dengan kenaikan/penurunan (Rp & %) dan laba bersih.
 *
 * Reuse rumus inti dari file yang sudah ada supaya konsisten:
 *   - HPP       : skuProduksi.hitungHppProduksi (sudah mendukung master/manual/jasa)
 *   - Hash      : skuProduksi.hashKomponen
 *   - Harga MP  : skuTokoListing.hitungListing (fee, laba, margin, harga usulan)
 *
 * Fungsi murni: tanpa akses DB/network, sehingga bisa diuji unit penuh.
 */
'use strict';

const { hitungHppProduksi, hashKomponen } = require('./skuProduksi');
const { hitungListing, rupiah } = require('./skuTokoListing');

/** Pemisah antar SKU komponen pada SKU Varian. */
const PEMISAH = '+';

/**
 * Pecah kode SKU Varian menjadi daftar kode komponen.
 * "DYT-003+MUYA-049+AO-4-B" -> ["DYT-003", "MUYA-049", "AO-4-B"]
 * Kode tanpa '+' menghasilkan satu elemen (dirinya sendiri).
 *
 * @param {string} sku
 * @returns {string[]}
 */
function parseKomponenSku(sku) {
  const s = String(sku || '').trim();
  if (!s) return [];
  return s
    .split(PEMISAH)
    .map(k => k.trim())
    .filter(Boolean);
}

/**
 * Susun kode SKU Varian kanonik dari daftar kode komponen.
 * Urutan dipertahankan (urutan komponen penyusun) — dipakai supaya SKU seragam
 * di seluruh marketplace.
 *
 * @param {string[]} daftarKode
 * @returns {string}
 */
function susunSkuVarian(daftarKode) {
  const list = Array.isArray(daftarKode) ? daftarKode : [];
  return list
    .map(k => String(k || '').trim())
    .filter(Boolean)
    .join(PEMISAH);
}

/** TRUE bila kode SKU berbentuk SKU Varian (memuat '+' di posisi yang sah). */
function adalahSkuVarian(sku) {
  return parseKomponenSku(sku).length > 1;
}

/**
 * Normalisasi satu baris komponen SKU Varian menjadi bentuk siap hitung.
 *
 * Tipe yang didukung:
 *   - 'sku'          : SKU penyusun (dari sku_master). HPP = harga_beli_baru SKU tsb.
 *   - 'bahan_manual' : bahan bebas (nama + harga diketik).
 *   - 'jasa'         : biaya jasa (qty selalu 1).
 *   - 'packaging'    : kardus/lakban/bubble wrap (nama + harga per pcs).
 *
 * Untuk kompatibilitas dengan `hitungHppProduksi`, tipe 'sku' dipetakan ke
 * 'bahan_master' (keduanya diambil dari sku_master) dan 'packaging' dipetakan ke
 * 'bahan_manual' (keduanya manual). Grup aslinya tetap dicatat di `grup`.
 *
 * @param {object} k
 * @returns {{ tipe:string, grup:string, nama:string, qty:number, hargaSatuan:number, subtotal:number, komponenSkuId:string|null }}
 */
function normalisasiKomponenVarian(k) {
  const tipeMentah = String(k?.tipe || '').toLowerCase();
  const grup = ['sku', 'bahan_manual', 'jasa', 'packaging', 'bahan_master'].includes(tipeMentah)
    ? tipeMentah
    : 'bahan_manual';

  // Petakan ke tipe yang dipahami hitungHppProduksi.
  let tipeInti = 'bahan_manual';
  if (grup === 'sku' || grup === 'bahan_master') tipeInti = 'bahan_master';
  else if (grup === 'jasa') tipeInti = 'jasa';

  const qty = tipeInti === 'jasa' ? 1 : Math.max(0, Number(k?.qty) || 0);
  const hargaSatuan = Math.max(0, Number(k?.hargaSatuan ?? k?.harga_satuan) || 0);
  const nama = String(k?.namaBebas ?? k?.nama_bebas ?? k?.nama ?? '').trim();
  const komponenSkuId = k?.komponenSkuId ?? k?.komponen_sku_id ?? null;

  return {
    tipe: tipeInti,
    grup,
    nama,
    qty,
    hargaSatuan,
    subtotal: Math.round(qty * hargaSatuan),
    komponenSkuId: komponenSkuId || null,
  };
}

/**
 * Hitung HPP SKU Varian dari komponen penyusun + jasa + packaging.
 *
 * @param {Array} komponen
 * @returns {{
 *   subtotalSku:number, subtotalManual:number, subtotalJasa:number, subtotalPackaging:number,
 *   totalHpp:number,
 *   jumlahSku:number, jumlahManual:number, jumlahJasa:number, jumlahPackaging:number,
 *   items:Array, valid:boolean, alasan:string[]
 * }}
 */
function hitungHppVarian(komponen) {
  const list = Array.isArray(komponen) ? komponen : [];
  const items = list.map(normalisasiKomponenVarian);

  let subtotalSku = 0, subtotalManual = 0, subtotalJasa = 0, subtotalPackaging = 0;
  let jumlahSku = 0, jumlahManual = 0, jumlahJasa = 0, jumlahPackaging = 0;

  for (const it of items) {
    if (it.grup === 'sku' || it.grup === 'bahan_master') { subtotalSku += it.subtotal; jumlahSku++; }
    else if (it.grup === 'jasa') { subtotalJasa += it.subtotal; jumlahJasa++; }
    else if (it.grup === 'packaging') { subtotalPackaging += it.subtotal; jumlahPackaging++; }
    else { subtotalManual += it.subtotal; jumlahManual++; }
  }

  const totalHpp = subtotalSku + subtotalManual + subtotalJasa + subtotalPackaging;

  // Validasi ringan: minimal satu baris berharga.
  const alasan = [];
  if (items.length === 0) alasan.push('Belum ada komponen SKU penyusun.');
  else if (totalHpp <= 0) alasan.push('Total HPP masih 0 — isi harga komponen.');

  return {
    subtotalSku,
    subtotalManual,
    subtotalJasa,
    subtotalPackaging,
    totalHpp,
    jumlahSku,
    jumlahManual,
    jumlahJasa,
    jumlahPackaging,
    items,
    valid: alasan.length === 0,
    alasan: [...new Set(alasan)],
  };
}

/**
 * Hash komponen SKU Varian. Memakai hashKomponen yang sama (memetakan tipe dulu).
 * Perubahan harga/qty/tipe akan mengubah hash.
 *
 * @param {Array} komponen
 * @returns {string}
 */
function hashKomponenVarian(komponen) {
  const list = Array.isArray(komponen) ? komponen : [];
  const untukHash = list.map(k => {
    const n = normalisasiKomponenVarian(k);
    const kunci = (n.grup === 'sku' || n.grup === 'bahan_master')
      ? n.komponenSkuId
      : `${n.grup}:${n.nama}`;
    return {
      tipe: n.tipe,
      komponenSkuId: kunci,
      nama: n.nama,
      qty: n.qty,
      hargaSatuan: n.hargaSatuan,
    };
  });
  return hashKomponen(untukHash);
}

/**
 * Hitung rekomendasi harga jual SKU Varian untuk SATU toko marketplace, plus
 * PERBANDINGAN dengan harga jual lama.
 *
 * Memakai rumus `hitungListing` supaya konsisten dengan panel Tayang Marketplace:
 *   harga usulan = harga yang membuat margin HPP → target tercapai.
 *
 * Perbandingan lama vs baru:
 *   - selisihRp     = hargaBaru − hargaLama  (positif = NAIK, negatif = TURUN)
 *   - selisihPersen = selisihRp / hargaLama × 100
 *   - labaBersihBaru / marginBersihBaru = laba bersih (setelah fee+dll) pada harga BARU
 *
 * @param {number} totalHpp  HPP SKU Varian
 * @param {object} setelan   { feePersen, feeLain, feeNominal, pajakPersen, operasionalPersen, targetMargin, diskonNominal? }
 * @param {number} hargaLama harga jual lama SKU ini (Rp) — acuan perbandingan
 * @returns {object}
 */
function rekomendasiHargaVarian(totalHpp, setelan, hargaLama) {
  const lama = Math.max(0, Number(hargaLama) || 0);
  const s = setelan || {};

  const dasar = {
    feePersen: Number(s.feePersen) || 0,
    feeLain: Number(s.feeLain) || 0,
    feeNominal: Number(s.feeNominal) || 0,
    hpp: Number(totalHpp) || 0,
    targetMargin: Number(s.targetMargin) || 0,
    pajakPersen: Number(s.pajakPersen) || 0,
    operasionalPersen: Number(s.operasionalPersen) || 0,
    diskon: Number(s.diskonNominal) || 0,
  };

  // hitungListing menghitung harga usulan & laba dari HPP + setelan toko.
  const hit = hitungListing({ ...dasar, hargaReal: lama > 0 ? lama : 1 });
  const hargaBaru = hit.hargaUsulan ?? null;

  // Laba bersih dihitung ULANG pada harga BARU (bukan harga lama).
  let labaBersihBaru = null;
  let marginBersihBaru = null;
  if (hargaBaru !== null && hargaBaru > 0) {
    const hitBaru = hitungListing({ ...dasar, hargaReal: hargaBaru });
    labaBersihBaru = hitBaru.laba;
    marginBersihBaru = hitBaru.marginAktual;
  }

  // Laba bersih pada harga LAMA (untuk pembanding cepat).
  let labaLama = null;
  let marginLama = null;
  if (lama > 0) {
    const hitLama = hitungListing({ ...dasar, hargaReal: lama });
    labaLama = hitLama.laba;
    marginLama = hitLama.marginAktual;
  }

  // Perbandingan lama vs baru.
  let selisihRp = null;
  let selisihPersen = null;
  let arah = 'tidak-berubah';
  if (hargaBaru !== null && lama > 0) {
    selisihRp = hargaBaru - lama;
    selisihPersen = lama > 0 ? (selisihRp / lama) * 100 : null;
    arah = selisihRp > 0 ? 'naik' : selisihRp < 0 ? 'turun' : 'tidak-berubah';
  }

  return {
    hargaJual: hargaBaru,
    hargaLama: lama > 0 ? lama : null,
    // Perbandingan
    selisihRp,
    selisihPersen,
    arah, // 'naik' | 'turun' | 'tidak-berubah'
    // Laba bersih (setelah fee & beban)
    labaBersihBaru,
    marginBersihBaru,
    labaLama,
    marginLama,
    // Detail biaya
    feePersen: hit.feePersen,
    feeTotal: hit.feeTotal,
    hppEfektif: hit.hppEfektif,
    targetMargin: Number(s.targetMargin) || 0,
    valid: hargaBaru !== null,
    alasan: hit.alasan || [],
  };
}

/**
 * Rekomendasi harga untuk SEMUA toko marketplace sekaligus.
 *
 * @param {number} totalHpp
 * @param {Array<object>} daftarToko  baris dari marketplace_toko (id, nama, marketplace, persenFee, ...)
 * @param {number} hargaLama
 * @returns {Array<object>} satu baris per toko
 */
function rekomendasiSemuaTokoVarian(totalHpp, daftarToko, hargaLama) {
  const list = Array.isArray(daftarToko) ? daftarToko : [];
  return list.map(t => {
    const r = rekomendasiHargaVarian(totalHpp, {
      feePersen: t.persenFee || t.feePersen || 0,
      feeLain: t.feeLain || 0,
      feeNominal: t.feeNominal || 0,
      pajakPersen: t.pajakPersen || 0,
      operasionalPersen: t.operasionalPersen || 0,
      targetMargin: t.targetMargin || 0,
    }, hargaLama);
    return {
      tokoId: t.id || '',
      tokoNama: t.nama || '',
      marketplace: t.marketplace || '',
      ...r,
    };
  });
}

/**
 * Format teks perbandingan harga siap tampil.
 * Contoh: { arah:'naik', text:'▲ naik Rp 12.000 (8,3%)' }
 *
 * @param {number|null} selisihRp
 * @param {number|null} selisihPersen
 * @returns {{ arah:string, text:string }}
 */
function formatSelisih(selisihRp, selisihPersen) {
  const rp = Number(selisihRp);
  const pct = Number(selisihPersen);
  if (!Number.isFinite(rp) || rp === 0) {
    return { arah: 'tidak-berubah', text: '— tetap' };
  }
  const naik = rp > 0;
  const tanda = naik ? '▲ naik' : '▼ turun';
  const nominal = rupiah(Math.abs(rp));
  const persen = Number.isFinite(pct) ? ` (${Math.abs(pct).toFixed(1).replace('.', ',')}%)` : '';
  return { arah: naik ? 'naik' : 'turun', text: `${tanda} ${nominal}${persen}` };
}

module.exports = {
  PEMISAH,
  parseKomponenSku,
  susunSkuVarian,
  adalahSkuVarian,
  normalisasiKomponenVarian,
  hitungHppVarian,
  hashKomponenVarian,
  rekomendasiHargaVarian,
  rekomendasiSemuaTokoVarian,
  formatSelisih,
  // Re-export supaya UI cukup import dari satu tempat.
  hitungHppProduksi,
  rupiah,
};

