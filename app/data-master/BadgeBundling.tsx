'use client';

import React from 'react';

/**
 * Badge penanda SKU Bundling (SKU BARU dari gabungan SKU komponen) di Daftar SKU.
 * Warna oranye agar beda dengan badge 🔧 Produksi (ungu) & 🔗 Varian (teal).
 */
export function BadgeBundling({ hpp, ringkas = false }: { hpp?: number; ringkas?: boolean }) {
  const nilai = Number(hpp) || 0;
  const judul = nilai > 0
    ? `SKU Bundling (gabungan) — HPP Rp ${nilai.toLocaleString('id-ID')}`
    : 'SKU Bundling (gabungan) — HPP belum dihitung';

  return (
    <span
      title={judul}
      aria-label={judul}
      className={`inline-flex items-center gap-1 rounded-full bg-orange-100 text-[9px] font-bold uppercase tracking-wide text-orange-700 ${
        ringkas ? 'px-1 py-0.5' : 'mt-0.5 px-1.5 py-0.5'
      }`}
    >
      🎁{ringkas ? '' : ' Bundling'}
    </span>
  );
}
