'use client';

import React from 'react';

/**
 * Badge penanda SKU produksi/rakitan di Daftar SKU.
 *
 * Dulu hanya emoji 🔧 kecil di kolom kode sehingga sulit dikenali. Sekarang
 * berupa label bertuliskan "Produksi" lengkap dengan HPP saat kursor diarahkan.
 */
export function BadgeProduksi({ hpp, ringkas = false }: { hpp?: number; ringkas?: boolean }) {
  const nilai = Number(hpp) || 0;
  const judul = nilai > 0
    ? `SKU produksi (rakitan) — HPP Rp ${nilai.toLocaleString('id-ID')}`
    : 'SKU produksi (rakitan) — HPP belum dihitung';

  return (
    <span
      title={judul}
      aria-label={judul}
      className={`inline-flex items-center gap-1 rounded-full bg-violet-100 text-[9px] font-bold uppercase tracking-wide text-violet-700 ${
        ringkas ? 'px-1 py-0.5' : 'mt-0.5 px-1.5 py-0.5'
      }`}
    >
      🔧{ringkas ? '' : ' Produksi'}
    </span>
  );
}
