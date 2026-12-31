import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { LaporanStokReport } from './LaporanStokReport';

const mockData = {
  totalItem: 3,
  totalNilai: 500000,
  items: [
    { nama: 'Kopi', stok: 10, nilai: 200000, kategori: 'Minuman' },
    { nama: 'Gula', stok: 20, nilai: 300000, kategori: 'Sembako' },
  ],
};

describe('LaporanStokReport', () => {
  it('renders with period and summary', () => {
    render(<LaporanStokReport data={mockData} periode="Bulan Ini" />);
    expect(screen.getByText(/Laporan Stok/)).toBeInTheDocument();
    expect(screen.getByText('Total Item')).toBeInTheDocument();
    expect(screen.getByText('Total Nilai Inventaris')).toBeInTheDocument();
  });

  it('shows all items in table', () => {
    render(<LaporanStokReport data={mockData} periode="Bulan Ini" />);
    expect(screen.getByText('Kopi')).toBeInTheDocument();
    expect(screen.getByText('Gula')).toBeInTheDocument();
  });

  it('filters by search', () => {
    render(<LaporanStokReport data={mockData} periode="Bulan Ini" />);
    fireEvent.change(screen.getByPlaceholderText('🔍 Cari produk...'), {
      target: { value: 'Kopi' },
    });
    expect(screen.getByText('Kopi')).toBeInTheDocument();
    expect(screen.queryByText('Gula')).not.toBeInTheDocument();
  });

  it('menampilkan peringatan bila belum pernah ada stok opname', () => {
    render(<LaporanStokReport data={mockData} periode="Bulan Ini" />);
    expect(screen.getByText(/Belum pernah ada stok opname/i)).toBeInTheDocument();
  });

  it('menampilkan tanggal opname terakhir dan nilai selisihnya', () => {
    render(
      <LaporanStokReport
        data={{ ...mockData, opnameTerakhir: '2026-12-31', nilaiSelisihOpnameTerakhir: -25000 }}
        periode="Bulan Ini"
      />,
    );
    expect(screen.getByText('2026-12-31')).toBeInTheDocument();
    expect(screen.queryByText(/Belum pernah ada stok opname/i)).not.toBeInTheDocument();
    expect(screen.getByText(/25\.000/)).toBeInTheDocument();
  });

  it('menampilkan jumlah stok menipis dari data', () => {
    render(
      <LaporanStokReport
        data={{ ...mockData, totalStokMenipis: 2 }}
        periode="Bulan Ini"
      />,
    );
    expect(screen.getByText('Stok Menipis')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
  });
});
