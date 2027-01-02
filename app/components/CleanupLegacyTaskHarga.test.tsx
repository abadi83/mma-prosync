import React from 'react';
import { render } from '@testing-library/react';
import { CleanupLegacyTaskHarga } from './CleanupLegacyTaskHarga';

describe('CleanupLegacyTaskHarga — pembersih sekali-jalan', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('menghapus key legacy saat pertama kali dijalankan', () => {
    localStorage.setItem('mma_price_tasks', 'x');
    localStorage.setItem('mma_price_history', 'y');
    localStorage.setItem('mma_taskharga_settings', 'z');
    localStorage.setItem('mma_pending_task_skus', 'w');
    localStorage.setItem('mma_profil_nama', 'Tetap Ada'); // bukan legacy

    render(<CleanupLegacyTaskHarga />);

    expect(localStorage.getItem('mma_price_tasks')).toBeNull();
    expect(localStorage.getItem('mma_price_history')).toBeNull();
    expect(localStorage.getItem('mma_taskharga_settings')).toBeNull();
    expect(localStorage.getItem('mma_pending_task_skus')).toBeNull();
    // Data non-legacy tidak disentuh.
    expect(localStorage.getItem('mma_profil_nama')).toBe('Tetap Ada');
  });

  it('idempoten: tidak menghapus ulang setelah ditandai selesai', () => {
    localStorage.setItem('mma_cleanup_task_harga_legacy', '1');
    localStorage.setItem('mma_price_tasks', 'x');

    render(<CleanupLegacyTaskHarga />);

    // Flag sudah ada → key legacy tidak dihapus (snippet sudah pernah jalan).
    expect(localStorage.getItem('mma_price_tasks')).toBe('x');
  });

  it('aman bila localStorage kosong / tidak ada key legacy', () => {
    render(<CleanupLegacyTaskHarga />);
    expect(localStorage.getItem('mma_cleanup_task_harga_legacy')).toBe('1');
  });
});
