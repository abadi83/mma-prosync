/**
 * skuTokoListing.js — hitungan fee, laba, dan HARGA USULAN per SKU per toko marketplace.
 *
 * Fungsi murni tanpa akses DB/network supaya bisa diuji unit dan dipakai
 * baik oleh UI (preview) maupun service (saat simpan).
 */
'use strict';

/**
 * Hitung fee marketplace + laba + harga usulan dari harga tayang dan HPP.
 *
 * @param {object} input
 * @param {number} input.hargaReal     harga tayang di marketplace (Rp)
 * @param {number} [input.diskon]      diskon nominal (Rp), dipotong dari harga real
 * @param {number} [input.feePersen]   potongan marketplace dalam persen (mis. 8 = 8%)
 * @param {number} [input.feeNominal]  biaya tetap marketplace (Rp)
 * @param {number} [input.feeLain]     biaya lain dalam persen (mis. pajak 1.1)
 * @param {number} [input.hpp]         HPP/modal per unit (Rp)
 * @param {number} [input.targetMargin] target margin penjualan (%) untuk harga usulan
 * @returns {{ hargaSetelahDiskon:number, diterima:number, feeNominal:number, feePersen:number, hpp:number, laba:number|null, marginPersen:number|null, markupPersen:number|null, targetMargin:number, hargaUsulan:number|null, selisih:number|null, adaHarga:boolean, valid:boolean, alasan:string[] }}
 */

/**
 * Hitung fee marketplace + laba dari harga tayang dan HPP.
 *
 * @param {object} input
 * @param {number} input.hargaReal     harga tayang di marketplace (Rp)
 * @param {number} [input.diskon]      diskon nominal (Rp), dipotong dari harga real
 * @param {number} [input.feePersen]   potongan marketplace dalam persen (mis. 8 = 8%)
 * @param {number} [input.feeNominal]  biaya tetap marketplace (Rp)
 * @param {number} [input.feeLain]     biaya lain dalam persen (mis. pajak 1.1)
 * @param {number} [input.hpp]         HPP/modal per unit (Rp)
 * @param {number} [input.targetMargin] target margin penjualan (%) untuk harga usulan
 * @returns {{ hargaSetelahDiskon:number, diterima:number, feeNominal:number, feePersen:number, hpp:number, laba:number|null, marginPersen:number|null, markupPersen:number|null, targetMargin:number, hargaUsulan:number|null, selisih:number|null, adaHarga:boolean, valid:boolean, alasan:string[] }}
 */
function hitungListing(input) {
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const alasan = [];

  const hargaReal = num(input.hargaReal);
  const diskon = num(input.diskon);
  const feePersen = num(input.feePersen);
  const feeLain = num(input.feeLain);
  const feeNominal = num(input.feeNominal);
  const hpp = num(input.hpp);

  if (hargaReal < 0) alasan.push('Harga real tidak boleh negatif.');
  if (diskon < 0) alasan.push('Diskon tidak boleh negatif.');
  if (diskon > hargaReal) alasan.push('Diskon melebihi harga real.');
  if (feePersen < 0 || feePersen >= 100) alasan.push('Fee persen harus 0 sampai kurang dari 100.');
  if (feeLain < 0 || feeLain >= 100) alasan.push('Biaya lain harus 0 sampai kurang dari 100.');
  if (feeNominal < 0) alasan.push('Biaya tetap tidak boleh negatif.');

  const hargaSetelahDiskon = Math.max(0, hargaReal - diskon);
  // Fee nominal kita: persen potongan MP + biaya lain, ditambah biaya tetap.
  const totalPersen = feePersen + feeLain;
  const potongan = hargaSetelahDiskon * totalPersen / 100;
  const feeTotal = potongan + feeNominal;
  const diterima = hargaSetelahDiskon - feeTotal;

  const valid = alasan.length === 0 && hargaReal > 0;
  if (hargaReal <= 0) alasan.push('Harga real belum diisi.');

  // Laba hanya bermakna bila HPP diketahui (> 0) DAN data dasar valid.
  const adaHpp = hpp > 0 && valid;
  const laba = adaHpp ? diterima - hpp : null;

  // ── Harga usulan: harga tayang agar margin penjualan mencapai target ──
  // Rumus: harga = (HPP + biaya tetap) / (1 - fee% - target margin%)
  const targetMargin = num(input.targetMargin);
  let hargaUsulan = null;
  let selisih = null;
  if (adaHpp && targetMargin > 0 && targetMargin < 100) {
    const penyebut = 1 - totalPersen / 100 - targetMargin / 100;
    if (penyebut > 1e-9) {
      hargaUsulan = Math.ceil((hpp + feeNominal) / penyebut);
      if (hargaReal > 0) selisih = hargaReal - hargaUsulan;
    } else {
      alasan.push('Fee + target margin tidak boleh 100% atau lebih.');
    }
  }

  return {
    hargaSetelahDiskon,
    diterima,
    feeNominal: feeTotal,
    feePersen: totalPersen,
    hpp,
    laba,
    marginPersen: adaHpp && diterima > 0 ? (laba / diterima) * 100 : null,
    markupPersen: adaHpp ? (laba / hpp) * 100 : null,
    targetMargin,
    hargaUsulan,
    selisih,
    /** true bila harga tayang sudah >= harga usulan (margin terpenuhi). */
    adaHarga: hargaUsulan !== null && selisih !== null ? selisih >= 0 : false,
    valid,
    alasan: [...new Set(alasan)],
  };
}

/**
 * Ringkasan laba dari beberapa listing (untuk panel Master SKU).
 * Listing tanpa HPP dihitung "tanpa laba" dan tidak memengaruhi total.
 *
 * @param {Array<{laba:number|null}>} listings
 */
function ringkasListing(listings) {
  const list = Array.isArray(listings) ? listings : [];
  const denganLaba = list.filter(l => typeof l.laba === 'number' && Number.isFinite(l.laba));
  const total = denganLaba.reduce((s, l) => s + l.laba, 0);
  return {
    jumlah: list.length,
    jumlahAdaHpp: denganLaba.length,
    jumlahTanpaHpp: list.length - denganLaba.length,
    totalLaba: total,
    labaRataRata: denganLaba.length ? total / denganLaba.length : null,
  };
}

/** Format rupiah ringkas untuk UI. */
function rupiah(v) {
  if (v === null || v === undefined || v === '') return '-';
  const n = Number(v);
  if (!Number.isFinite(n)) return '-';
  return 'Rp ' + n.toLocaleString('id-ID', { maximumFractionDigits: 0 });
}

module.exports = { hitungListing, ringkasListing, rupiah };
