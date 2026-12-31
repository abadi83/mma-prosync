import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import LaporanPage from './page';
import { Providers } from '@/app/providers';

const renderWithProviders = (ui: React.ReactElement) => render(<Providers>{ui}</Providers>);

describe('LaporanPage', () => {
  it('renders header and selectors', () => {
    renderWithProviders(<LaporanPage />);
    expect(screen.getByText('Laporan')).toBeInTheDocument();
    expect(screen.getByText('Finance')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /laba rugi/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /arus kas/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /stok/i })).toBeInTheDocument();
  });

  it('shows Laba Rugi by default', async () => {
    renderWithProviders(<LaporanPage />);
    await waitFor(() => {
      expect(screen.getByText('Pendapatan Kotor')).toBeInTheDocument();
      expect(screen.getByText(/Laba Bersih/)).toBeInTheDocument();
    }, { timeout: 3000 });
  });

  it('switches to Arus Kas', async () => {
    renderWithProviders(<LaporanPage />);
    fireEvent.click(screen.getByRole('button', { name: /arus kas/i }));
    await waitFor(() => {
      expect(screen.getByText('Saldo Awal')).toBeInTheDocument();
      expect(screen.getByText('Saldo Akhir')).toBeInTheDocument();
    }, { timeout: 3000 });
  });

  it('switches to Laporan Stok', async () => {
    // Stok sekarang dibaca dari API (sku_master). Di jsdom tidak ada server, jadi
    // navigasi ke tab Stok stubbed: fungsi komponen tetap dirender, fetch no-op.
    // Kebenaran angka diverifikasi di app/laporan/components/LaporanStokReport.test.tsx.
    const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async () => {
      throw new Error('fetch disabled in test');
    });
    renderWithProviders(<LaporanPage />);
    fireEvent.click(screen.getByRole('button', { name: /📦 Stok/i }));
    await waitFor(() => {
      // Tab Stok aktif (fetch stok gagal di test → tampil tombol "Coba lagi").
      expect(screen.getByRole('button', { name: 'Coba lagi' })).toBeInTheDocument();
    }, { timeout: 3000 });
    fetchSpy.mockRestore();
  });
});
