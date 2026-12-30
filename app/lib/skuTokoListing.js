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
  // Derivasi (margin = laba / diterima):
  //   diterima = H(1 − fee − ops) − tetap
  //   laba     = diterima − hppEfektif
  //   target:  (diterima − hppEfektif) / diterima = m
  //   → diterima = hppEfektif / (1 − m)
  //   → H = (hppEfektif / (1 − m) + tetap) / (1 − fee − ops)
  //
  // Catatan: biaya tetap TIDAK dibagi (1−m) karena fee persen dihitung dari H,
  // bukan dari (H − tetap). Versi lama membagi seluruh (hpp+tetap) dengan
  // (1−fee−m) sehingga harga menggelembung dan margin jadi jauh di atas target.
  const targetMargin = num(input.targetMargin);
  let hargaUsulan = null;
  let selisih = null;
  if (adaHpp && targetMargin > 0 && targetMargin < 100) {
    const penyebut = 1 - totalPersen / 100 - operasionalPersen / 100;
    if (penyebut > 1e-9) {
      const diterimaButuh = hppEfektif / (1 - targetMargin / 100);
      hargaUsulan = Math.ceil((diterimaButuh + feeNominal) / penyebut);
      if (hargaReal > 0) selisih = hargaReal - hargaUsulan;
    } else {
      alasan.push('Fee + operasional tidak boleh 100% atau lebih.');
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
 * Analisis dampak diskon: bandingkan margin SEBELUM vs SESUDAH diskon,
 * lalu hitung harga tayang yang diperlukan agar margin tetap sesuai target.
 *
 * @param {object} input
 * @param {number} input.hargaReal    harga tayang saat ini (Rp)
 * @param {number} [input.diskonUji]  diskon persen yang ingin diuji (mis. 10)
 * @param {number} [input.feePersen]  potongan marketplace (%)
 * @param {number} [input.feeNominal] biaya tetap marketplace (Rp)
 * @param {number} [input.feeLain]    biaya lain (%)
 * @param {number} [input.hpp]        HPP per unit (Rp)
 * @param {number} [input.targetMargin] target margin (%)
 * @param {number} [input.pajakPersen]  pajak (%)
 * @param {number} [input.operasionalPersen] biaya operasional (%)
 * @returns {{
 *   sebelum: { harga:number, hargaSetelahDiskon:number, diterima:number, laba:number|null, margin:number|null, marginTercapai:boolean },
 *   sesudah: { harga:number, diskonPersen:number, potongan:number, hargaSetelahDiskon:number, diterima:number, laba:number|null, margin:number|null, marginTercapai:boolean },
 *   selisih: { laba:number|null, margin:number|null, harga:number },
 *   rekomendasi: { hargaTayang:number|null, diskonPersen:number, potongan:number|null, hargaSetelahDiskon:number|null, laba:number|null, margin:number|null, perluNaik:number|null },
 *   peringatan: string[]
 * }}
 */
function analisisDiskon(input) {
  const hargaAwal = Number(input.hargaReal) || 0;
  const diskonUji = Math.min(100, Math.max(0, Number(input.diskonUji) || 0));
  const targetMargin = Number(input.targetMargin) || 0;

  const dasar = {
    feePersen: Number(input.feePersen) || 0,
    feeNominal: Number(input.feeNominal) || 0,
    feeLain: Number(input.feeLain) || 0,
    hpp: Number(input.hpp) || 0,
    targetMargin,
    pajakPersen: Number(input.pajakPersen) || 0,
    operasionalPersen: Number(input.operasionalPersen) || 0,
  };

  // 1. Kondisi SEKARANG (harga awal, tanpa diskon tambahan)
  const sebelum = hitungListing({ ...dasar, hargaReal: hargaAwal, diskon: 0 });

  // 2. Kondisi SETELAH diskon uji (diskon nominal = harga × %)
  const potonganUji = Math.round(hargaAwal * diskonUji / 100);
  const sesudah = hitungListing({ ...dasar, hargaReal: hargaAwal, diskon: potonganUji });

  const peringatan = [];
  const selisihLaba = sebelum.laba !== null && sesudah.laba !== null ? sesudah.laba - sebelum.laba : null;
  const selisihMargin = sebelum.marginAktual !== null && sesudah.marginAktual !== null
    ? sesudah.marginAktual - sebelum.marginAktual
    : null;

  // 3. REKOMENDASI: harga tayang agar SETELAH diskon margin tetap = target
  //    (a) diterima yang dibutuhkan agar margin = m:  hppEfektif / (1 − m)
  //    (b) harga efektif = (diterima + biaya tetap) / (1 − fee − ops)
  //    (c) harga tayang   = harga efektif / (1 − diskon%)
  let rekomendasi = { hargaTayang: null, diskonPersen: diskonUji, potongan: null, hargaSetelahDiskon: null, laba: null, margin: null, perluNaik: null };
  if (sebelum.valid && sebelum.hpp > 0 && targetMargin > 0 && targetMargin < 100) {
    const hppEfektif = sebelum.hppEfektif;
    const totalPersen = dasar.feePersen + dasar.feeLain;
    const penyebut = 1 - totalPersen / 100 - dasar.operasionalPersen / 100;
    if (penyebut > 1e-9 && diskonUji < 100) {
      // (a)+(b) harga efektif yang dibutuhkan agar margin = target
      const diterimaButuh = hppEfektif / (1 - targetMargin / 100);
      const hargaEfektifButuh = (diterimaButuh + dasar.feeNominal) / penyebut;
      // (c) naikkan ke harga tayang sebelum diskon
      const hargaTayangButuh = Math.ceil(hargaEfektifButuh / (1 - diskonUji / 100));
      const potonganBulat = Math.round(hargaTayangButuh * diskonUji / 100);
      const cek = hitungListing({ ...dasar, hargaReal: hargaTayangButuh, diskon: potonganBulat });
      rekomendasi = {
        hargaTayang: hargaTayangButuh,
        diskonPersen: diskonUji,
        potongan: potonganBulat,
        hargaSetelahDiskon: cek.hargaSetelahDiskon,
        laba: cek.laba,
        margin: cek.marginAktual,
        perluNaik: hargaTayangButuh - hargaAwal,
      };
    } else if (penyebut <= 1e-9) {
      peringatan.push('Fee + operasional ≥ 100% — rekomendasi tidak bisa dihitung.');
    }
  } else if (targetMargin <= 0) {
    peringatan.push('Isi Target Margin di setelan toko agar rekomendasi harga bisa dihitung.');
  } else if (sebelum.hpp <= 0) {
    peringatan.push('HPP SKU belum diisi — rekomendasi harga tidak bisa dihitung.');
  }

  // 4. Peringatan bila diskon membuat margin turun/rugi
  if (sesudah.laba !== null && sesudah.laba < 0) {
    peringatan.push(`⚠️ Diskon ${diskonUji}% membuat SKU RUGI (laba ${Math.round(sesudah.laba)}).`);
  } else if (targetMargin > 0 && sesudah.marginAktual !== null && sesudah.marginAktual < targetMargin) {
    peringatan.push(
      `⚠️ Margin turun dari ${sebelum.marginAktual?.toFixed(1)}% ke ${sesudah.marginAktual.toFixed(1)}% ` +
      `(di bawah target ${targetMargin}%).`
    );
  }

  return {
    sebelum: {
      harga: hargaAwal,
      hargaSetelahDiskon: sebelum.hargaSetelahDiskon,
      diterima: sebelum.diterima,
      laba: sebelum.laba,
      margin: sebelum.marginAktual,
      marginTercapai: sebelum.targetTercapai,
    },
    sesudah: {
      harga: hargaAwal,
      diskonPersen: diskonUji,
      potongan: potonganUji,
      hargaSetelahDiskon: sesudah.hargaSetelahDiskon,
      diterima: sesudah.diterima,
      laba: sesudah.laba,
      margin: sesudah.marginAktual,
      marginTercapai: sesudah.targetTercapai,
    },
    selisih: { laba: selisihLaba, margin: selisihMargin, harga: potonganUji },
    rekomendasi,
    peringatan: [...new Set(peringatan)],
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

module.exports = { hitungListing, analisisDiskon, ringkasListing, rupiah };
