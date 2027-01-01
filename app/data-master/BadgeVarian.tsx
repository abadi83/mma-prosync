'use client';

import React from 'react';

/**
 * Badge penanda SKU Varian (gabungan beberapa SKU komponen) di Daftar SKU.
 * Warna TEAL agar beda dengan badge 🔧 Produksi (ungu).
 */
export function BadgeVarian({ hpp, ringkas = false }: { hpp?: number; ringkas?: boolean }) {
  const nilai = Number(hpp) || 0;
  const judul = nilai > 0
    ? `SKU Varian (gabungan) — HPP Rp ${nilai.toLocaleString('id-ID')}`
    : 'SKU Varian (gabungan) — HPP belum dihitung';

  return (
    <span
      title={judul}
      aria-label={judul}
      className={`inline-flex items-center gap-1 rounded-full bg-teal-100 text-[9px] font-bold uppercase tracking-wide text-teal-700 ${
        ringkas ? 'px-1 py-0.5' : 'mt-0.5 px-1.5 py-0.5'
      }`}
    >
      🔗{ringkas ? '' : ' Varian'}
    </span>
  );
}
