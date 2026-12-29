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
 * @param {number} [input.feeLain]     biaya lain dalam persen
 * @param {number} [input.hpp]         HPP/modal per unit (Rp)
 * @param {number} [input.targetMargin] target margin penjualan (%) untuk harga usulan
 * @param {number} [input.pajakPersen] pajak penjualan (%) — menaikkan HPP efektif
 * @param {number} [input.operasionalPersen] biaya operasional (%) — dipotong dari nilai jual
 * @returns {{ hargaSetelahDiskon:number, diterima:number, feeNominal:number, feePotonganPersen:number, feeTetap:number, feeTotal:number, feePersen:number, hpp:number, hppEfektif:number, pajakPersen:number, operasionalPersen:number, biayaOperasional:number, laba:number|null, marginPersen:number|null, marginAktual:number|null, markupPersen:number|null, targetMargin:number, hargaUsulan:number|null, selisih:number|null, targetTercapai:boolean, adaHarga:boolean, valid:boolean, alasan:string[] }}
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
  const pajakPersen = num(input.pajakPersen);
  const operasionalPersen = num(input.operasionalPersen);

  if (hargaReal < 0) alasan.push('Harga real tidak boleh negatif.');
  if (diskon < 0) alasan.push('Diskon tidak boleh negatif.');
  if (diskon > hargaReal) alasan.push('Diskon melebihi harga real.');
  if (feePersen < 0 || feePersen >= 100) alasan.push('Fee persen harus 0 sampai kurang dari 100.');
  if (feeLain < 0 || feeLain >= 100) alasan.push('Biaya lain harus 0 sampai kurang dari 100.');
  if (feeNominal < 0) alasan.push('Biaya tetap tidak boleh negatif.');
  if (pajakPersen < 0 || pajakPersen >= 100) alasan.push('Pajak harus 0 sampai kurang dari 100.');
  if (operasionalPersen < 0 || operasionalPersen >= 100) alasan.push('Biaya operasional harus 0 sampai kurang dari 100.');

  const hargaSetelahDiskon = Math.max(0, hargaReal - diskon);
  // Fee = potongan persen (dari harga) + biaya tetap.
  // Dipisah jelas supaya UI tidak menampilkan "30% • Rp 2.503" yang menyesatkan.
  const totalPersen = feePersen + feeLain;
  /** Potongan berbasis persen (Rp). */
  const feePotonganPersen = Math.round(hargaSetelahDiskon * totalPersen / 100);
  /** Biaya tetap dari setelan toko (Rp). */
  const feeTetap = feeNominal;
  /** Total fee yang dipotong marketplace (Rp) = potongan persen + biaya tetap. */
  const feeTotal = feePotonganPersen + feeTetap;
  /** Biaya operasional (Rp) — iklan, packing, kirim, retur, admin. */
  const biayaOperasional = Math.round(hargaSetelahDiskon * operasionalPersen / 100);
  /** Uang yang benar-benar masuk setelah fee marketplace & operasional. */
  const diterima = hargaSetelahDiskon - feeTotal - biayaOperasional;

  const valid = alasan.length === 0 && hargaReal > 0;
  if (hargaReal <= 0) alasan.push('Harga real belum diisi.');

  // Laba hanya bermakna bila HPP diketahui (> 0) DAN data dasar valid.
  // Pajak menaikkan HPP efektif (pola sama dengan hargaKanal.ts). Dibulatkan ke rupiah.
  const hppEfektif = Math.round(hpp * (1 + pajakPersen / 100));
  const adaHpp = hpp > 0 && valid;
  const laba = adaHpp ? diterima - hppEfektif : null;

  // ── Harga usulan: harga tayang agar margin penjualan mencapai target ──
  // Rumus: harga = (HPP efektif + biaya tetap) / (1 - fee% - operasional% - target margin%)
  const targetMargin = num(input.targetMargin);
  let hargaUsulan = null;
  let selisih = null;
  if (adaHpp && targetMargin > 0 && targetMargin < 100) {
    const penyebut = 1 - totalPersen / 100 - operasionalPersen / 100 - targetMargin / 100;
    if (penyebut > 1e-9) {
      hargaUsulan = Math.ceil((hppEfektif + feeNominal) / penyebut);
      if (hargaReal > 0) selisih = hargaReal - hargaUsulan;
    } else {
      alasan.push('Fee + operasional + target margin tidak boleh 100% atau lebih.');
    }
  }

  // Margin aktual (sudah memperhitungkan fee + operasional).
  const marginAktual = adaHpp && diterima > 0 ? (laba / diterima) * 100 : null;

  // ── Penentu "target tercapai" ──
  // Acuan UTAMA adalah margin aktual vs target, BUKAN selisih harga.
  // Selisih harga hanya pembanding; Math.ceil bisa membuatnya −Rp1 walau margin
  // sudah lewat target. Toleransi 1 rupiah menyerap efek pembulatan itu.
  let targetTercapai = false;
  if (adaHpp && targetMargin > 0 && marginAktual !== null) {
    targetTercapai = marginAktual >= targetMargin || (selisih !== null && selisih >= -1);
  }

  return {
    hargaSetelahDiskon,
    diterima,
    feeNominal: feeTotal,
    feePotonganPersen,
    feeTetap,
    feeTotal,
    feePersen: totalPersen,
    hpp,
    hppEfektif,
    pajakPersen,
    operasionalPersen,
    biayaOperasional,
    laba,
    marginPersen: marginAktual,
    markupPersen: adaHpp && hppEfektif > 0 ? (laba / hppEfektif) * 100 : null,
    targetMargin,
    hargaUsulan,
    selisih,
    marginAktual,
    /** true bila margin aktual sudah mencapai target (acuan utama). */
    targetTercapai,
    /** Kompatibilitas: sama dengan targetTercapai. */
    adaHarga: targetTercapai,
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
