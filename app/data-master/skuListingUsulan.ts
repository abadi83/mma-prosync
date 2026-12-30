import { hitungListing } from '@/app/lib/skuTokoListing';

/** Harga tayang untuk target margin terhadap penerimaan, termasuk diskon listing. */
export function hitungUsulanTayang(input: {
  harga: number; hpp: number; feePersen: number; feeNominal: number;
  operasionalPersen: number; pajakPersen: number; targetMargin: number;
  diskonPersen: number; diskonNominal: number;
}) {
  const { harga, hpp, feePersen, feeNominal, operasionalPersen, pajakPersen, targetMargin, diskonPersen, diskonNominal } = input;
  const values = Object.values(input);
  if (values.some(v => !Number.isFinite(v) || v < 0) || hpp <= 0 || targetMargin >= 100 || diskonPersen >= 100 || feePersen + operasionalPersen >= 100 || pajakPersen >= 100) return null;
  const hppEfektif = Math.round(hpp * (1 + pajakPersen / 100));
  const efektif = (hppEfektif / (1 - targetMargin / 100) + feeNominal) / (1 - (feePersen + operasionalPersen) / 100);
  let usulan = Math.ceil((efektif + diskonNominal) / (1 - diskonPersen / 100));
  const hitung = (price: number) => {
    const diskon = Math.min(price, Math.round(price * diskonPersen / 100) + diskonNominal);
    return hitungListing({ hargaReal: price, diskon, hpp, feePersen, feeNominal, operasionalPersen, pajakPersen, targetMargin });
  };
  // Pembulatan fee, operasional, dan diskon dapat mengurangi margin beberapa rupiah.
  for (let i = 0; i < 10000; i++, usulan++) {
    const hasil = hitung(usulan);
    if (hasil.marginAktual !== null && hasil.marginAktual >= targetMargin) {
      return { hargaUsulan: usulan, saatIni: hitung(harga), hasil };
    }
  }
  return null;
}
