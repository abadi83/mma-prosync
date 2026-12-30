/**
 * skuProduksi.js — hitung HPP & rekomendasi harga jual untuk SKU Olahan/Produksi.
 *
 * SKU produksi HPP-nya bukan harga beli langsung, melainkan:
 *   HPP = Σ(qty × harga_satuan) bahan_master
 *       + Σ(qty × harga_satuan) bahan_manual
 *       + Σ(harga_satuan) jasa
 *
 * Fungsi murni: tanpa akses DB/network, sehingga bisa diuji unit penuh.
 */
'use strict';

const TIPE_VALID = ['bahan_master', 'bahan_manual', 'jasa'];

/** Suffix kode yang dianggap penanda varian/rakitan. */
const SUFFIX_VARIAN = ['-COATING', '-COV', '-RAKIT', '-ASSY', '-SET'];

/** Calon suffix yang ditawarkan saat kode SKU bentrok. */
const SUFFIX_SARAN = ['-COATING', '-RAKIT', '-SET', '-ASSY', '-01', '-02', '-NEW'];

/**
 * Buang suffix varian yang menumpuk di ujung kode.
 * "LEMARI-RAKIT" -> "LEMARI", "LEMARI-RAKIT-COATING" -> "LEMARI".
 */
function akarSku(sku) {
  const s = String(sku || '').trim();
  let hasil = s;
  let berubah = true;
  while (berubah) {
    berubah = false;
    for (const suf of SUFFIX_VARIAN) {
      if (hasil.toUpperCase().endsWith(suf) && hasil.length > suf.length) {
        hasil = hasil.slice(0, -suf.length);
        berubah = true;
        break;
      }
    }
  }
  return hasil || s;
}

/**
 * Susun daftar saran kode alternatif.
 * `terpakai` = fungsi yang mengembalikan true bila kode sudah dipakai.
 *
 * @param {string} sku
 * @param {(calon: string) => boolean} terpakai
 * @param {number} [maks]
 * @returns {string[]}
 */
function saranKodeSku(sku, terpakai, maks = 3) {
  const dasar = String(sku || '').trim();
  const saran = [];
  if (!dasar) return saran;
  const akar = akarSku(dasar);
  for (const suf of SUFFIX_SARAN) {
    const calon = `${akar}${suf}`;
    if (calon.toUpperCase() === dasar.toUpperCase()) continue;
    if (saran.some(s => s.toUpperCase() === calon.toUpperCase())) continue;
    if (terpakai(calon)) continue;
    saran.push(calon);
    if (saran.length >= maks) break;
  }
  return saran;
}

/**
 * Escape karakter wildcard LIKE (%, _) agar kode SKU diperlakukan harfiah.
 */
function escapeLike(kode) {
  return String(kode || '').replace(/([\\%_])/g, '\\$1');
}

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/**
 * Normalisasi & validasi satu komponen.
 * @returns {{ tipe:string, nama:string, qty:number, hargaSatuan:number, subtotal:number, valid:boolean, alasan:string[] }}
 */
function normalisasiKomponen(k) {
  const alasan = [];
  const tipe = TIPE_VALID.includes(k.tipe) ? k.tipe : 'bahan_manual';
  const qty = tipe === 'jasa' ? 1 : Math.max(0, num(k.qty));
  const hargaSatuan = Math.max(0, num(k.hargaSatuan ?? k.harga_satuan));
  const nama = String(k.namaBebas ?? k.nama_bebas ?? k.nama ?? '').trim();

  if (tipe !== 'jasa' && qty <= 0) alasan.push('Jumlah bahan harus lebih dari 0.');
  if (hargaSatuan <= 0) alasan.push('Harga satuan harus lebih dari 0.');
  if (tipe === 'bahan_manual' && !nama) alasan.push('Nama bahan manual wajib diisi.');
  if (tipe === 'bahan_master' && !(k.komponenSkuId ?? k.komponen_sku_id)) {
    alasan.push('SKU bahan wajib dipilih.');
  }
  if (tipe === 'jasa' && !nama) alasan.push('Nama biaya jasa wajib diisi.');

  return {
    tipe,
    nama,
    qty,
    hargaSatuan,
    subtotal: Math.round(qty * hargaSatuan),
    valid: alasan.length === 0,
    alasan: [...new Set(alasan)],
  };
}

/**
 * Hitung total HPP produksi dari daftar komponen.
 *
 * @param {Array} komponen  daftar bahan & jasa
 * @returns {{
 *   subtotalMaster:number, subtotalManual:number, subtotalJasa:number,
 *   totalHpp:number, jumlahMaster:number, jumlahManual:number, jumlahJasa:number,
 *   items:Array, valid:boolean, alasan:string[]
 * }}
 */
function hitungHppProduksi(komponen) {
  const list = Array.isArray(komponen) ? komponen : [];
  const items = list.map(normalisasiKomponen);

  let subtotalMaster = 0;
  let subtotalManual = 0;
  let subtotalJasa = 0;
  let jumlahMaster = 0;
  let jumlahManual = 0;
  let jumlahJasa = 0;
  const alasan = [];

  for (const it of items) {
    if (!it.valid) alasan.push(...it.alasan);
    if (it.tipe === 'bahan_master') { subtotalMaster += it.subtotal; jumlahMaster++; }
    else if (it.tipe === 'bahan_manual') { subtotalManual += it.subtotal; jumlahManual++; }
    else { subtotalJasa += it.subtotal; jumlahJasa++; }
  }

  if (items.length === 0) alasan.push('Belum ada komponen atau biaya jasa.');

  const totalHpp = subtotalMaster + subtotalManual + subtotalJasa;

  return {
    subtotalMaster,
    subtotalManual,
    subtotalJasa,
    totalHpp,
    jumlahMaster,
    jumlahManual,
    jumlahJasa,
    items,
    valid: alasan.length === 0 && totalHpp > 0,
    alasan: [...new Set(alasan)],
  };
}

/**
 * Hash ringkasan komponen + harga. Dipakai mendeteksi perubahan HPP bahan.
 * Perubahan harga satuan ATAU qty akan mengubah hash.
 */
function hashKomponen(komponen) {
  const list = Array.isArray(komponen) ? komponen : [];
  const ringkas = list
    .map(k => {
      const n = normalisasiKomponen(k);
      const kunci = (k.komponenSkuId ?? k.komponen_sku_id ?? n.nama ?? '').toString();
      return `${n.tipe}|${kunci}|${n.qty}|${n.hargaSatuan}`;
    })
    .sort() // urutan tidak memengaruhi hash
    .join(';');

  // Hash FNV-1a 32-bit (cukup untuk deteksi perubahan, tanpa dependency)
  let h = 0x811c9dc5;
  for (let i = 0; i < ringkas.length; i++) {
    h ^= ringkas.charCodeAt(i);
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * Rekomendasi harga jual dari HPP produksi, memakai setelan toko.
 * Memakai rumus yang SAMA dengan skuTokoListing (margin tepat sesuai target):
 *
 *   diterima butuh = (HPP × (1 + pajak%)) / (1 − margin%)
 *   harga jual     = (diterima butuh + biaya tetap) / (1 − fee% − ops% − diskon%)
 *
 * @param {number} hpp        total HPP produksi
 * @param {object} setelan    { feePersen, feeLain, feeNominal, pajakPersen, operasionalPersen, diskonPersen, targetMargin }
 * @returns {{ hargaJual:number|null, hargaSetelahDiskon:number|null, laba:number|null, margin:number|null, valid:boolean, alasan:string[] }}
 */
function rekomendasiHargaProduksi(hpp, setelan) {
  const alasan = [];
  const H = num(hpp);
  const feePersen = num(setelan?.feePersen);
  const feeLain = num(setelan?.feeLain);
  const feeNominal = num(setelan?.feeNominal);
  const pajakPersen = num(setelan?.pajakPersen);
  const operasionalPersen = num(setelan?.operasionalPersen);
  const diskonPersen = num(setelan?.diskonPersen);
  const targetMargin = num(setelan?.targetMargin);

  const kosong = { hargaJual: null, hargaSetelahDiskon: null, laba: null, margin: null, valid: false, alasan };

  if (H <= 0) { alasan.push('HPP produksi belum dihitung.'); return kosong; }
  if (targetMargin <= 0 || targetMargin >= 100) { alasan.push('Target margin harus 0 sampai kurang dari 100.'); return kosong; }

  const totalPersen = feePersen + feeLain;

  const hppEfektif = Math.round(H * (1 + pajakPersen / 100));
  const diterimaButuh = hppEfektif / (1 - targetMargin / 100);

  // Diskon dihitung dari HARGA TAYANG, sedangkan fee dihitung dari harga SETELAH diskon.
  // Maka:  harga_setelah_diskon = harga × (1 − d)
  //        diterima = harga_setelah_diskon × (1 − fee − ops) − tetap
  // → harga = (diterima_butuh + tetap) / [(1 − fee − ops) × (1 − d)]
  const d = diskonPersen / 100;
  const faktorFee = 1 - totalPersen / 100 - operasionalPersen / 100;
  if (faktorFee <= 1e-9) {
    alasan.push('Fee + biaya lain + operasional ≥ 100% — harga tidak bisa dihitung.');
    return kosong;
  }
  const penyebut2 = faktorFee * (1 - d);
  if (penyebut2 <= 1e-9) {
    alasan.push('Kombinasi fee, operasional, dan diskon terlalu besar.');
    return kosong;
  }

  const hargaJual = Math.ceil((diterimaButuh + feeNominal) / penyebut2);

  // Verifikasi: hitung ulang memakai urutan yang sama dengan klien
  const hargaSetelahDiskon = Math.round(hargaJual * (1 - d));
  const potongan = Math.round(hargaSetelahDiskon * (totalPersen + operasionalPersen) / 100);
  const diterima = hargaSetelahDiskon - potongan - feeNominal;
  const laba = diterima - hppEfektif;
  const margin = diterima > 0 ? (laba / diterima) * 100 : null;

  return {
    hargaJual,
    hargaSetelahDiskon,
    laba,
    margin,
    valid: true,
    alasan: [],
  };
}

module.exports = {
  hitungHppProduksi,
  normalisasiKomponen,
  hashKomponen,
  rekomendasiHargaProduksi,
  akarSku,
  saranKodeSku,
  escapeLike,
  TIPE_VALID,
  SUFFIX_VARIAN,
  SUFFIX_SARAN,
};
