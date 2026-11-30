
'use client';

/** Pencairan Saldo Marketplace → Kas Besar.
 *  Saldo MP per toko = Σ pendapatanBersih (upload Input Keuangan) − Σ pencairan.
 *  Saat dicairkan, uang pindah dari saldo MP ke Kas Besar (bukan pendapatan baru). */

export interface PencairanEntry {
  id: string;
  tanggal: string;      // YYYY-MM-DD
  marketplace: string;  // label marketplace
  tokoId: string;       // key unik: marketplace||tokoNama
  tokoNama: string;
  jumlah: number;
  keterangan: string;
  jurnalOtomatis?: true; // Hanya untuk pencairan baru; histori tidak diposting ulang.
}

export function jurnalPencairan(list: PencairanEntry[], jurnal: { referensi: string }[]) {
  const seen = new Set(jurnal.map(j => j.referensi));
  return list.flatMap(p => {
    const referensi = `pencairan:${p.id}`;
    if (!p.jurnalOtomatis || !p.id || seen.has(referensi)) return [];
    seen.add(referensi);
    return [{ id: referensi, referensi, tanggal: p.tanggal, createdAt: `${p.tanggal}T00:00:00`,
      akunDebitId: '1-1000', akunKreditId: '1-1100', nominal: p.jumlah,
      keterangan: `Pencairan ${p.tokoNama} — ${p.keterangan}` }];
  });
}

export const PENCAIRAN_STORAGE = 'mma_pencairan';

export function loadPencairan(): PencairanEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PENCAIRAN_STORAGE);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function savePencairan(list: PencairanEntry[]) {
  if (typeof window === 'undefined') return;
  try { localStorage.setItem(PENCAIRAN_STORAGE, JSON.stringify(list)); } catch {}
  try { window.dispatchEvent(new Event('pencairan-updated')); } catch {}
}

export function normalizeTokoKey(key: string): string {
  return key.split('||').map(part => part.trim().replace(/\s+/g, ' ').toLowerCase()).join('||');
}

export function bisaCairkan(jumlah: number, sisaToko: number, sisaTotal: number): boolean {
  return Number.isSafeInteger(jumlah) && jumlah > 0 && jumlah <= sisaToko && jumlah <= sisaTotal;
}

export function totalPencairan(list: PencairanEntry[], tokoId?: string): number {
  const key = tokoId ? normalizeTokoKey(tokoId) : undefined;
  return list.filter(p => !key || normalizeTokoKey(p.tokoId || '') === key).reduce((s, p) => s + (p.jumlah || 0), 0);
}
