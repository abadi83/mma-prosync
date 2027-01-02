'use client';

import { useEffect } from 'react';

/**
 * Pembersih sekali-jalan: menghapus sisa data Task Harga LAMA (localStorage)
 * dari browser user, karena Task Harga sudah pindah ke database.
 *
 * Idempoten: setelah berhasil dijalankan, ditandai lewat flag localStorage
 * `mma_cleanup_task_harga_legacy` agar tidak dijalankan ulang pada sesi berikutnya.
 * Aman: hanya menyentuh key milik fitur lama, tidak menyentuh data lain.
 */
const LEGACY_KEYS = [
  'mma_price_tasks',
  'mma_price_history',
  'mma_taskharga_settings',
  'mma_pending_task_skus',
];

const DONE_FLAG = 'mma_cleanup_task_harga_legacy';

export function CleanupLegacyTaskHarga() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      if (localStorage.getItem(DONE_FLAG)) return; // sudah bersih sebelumnya
      for (const key of LEGACY_KEYS) {
        try { localStorage.removeItem(key); } catch { /* abaikan key yang gagal */ }
      }
      localStorage.setItem(DONE_FLAG, '1');
    } catch { /* localStorage tidak tersedia — lewati */ }
  }, []);

  return null;
}
