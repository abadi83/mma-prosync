import React from 'react';
import { render, screen } from '@testing-library/react';
import { BadgeVarian } from './BadgeVarian';

describe('BadgeVarian — penanda SKU Varian di Daftar SKU', () => {
  it('menampilkan tulisan "Varian" (bukan sekadar emoji)', () => {
    render(<BadgeVarian hpp={150000} />);
    expect(screen.getByText(/Varian/)).toBeInTheDocument();
  });

  it('judul badge memuat HPP yang sudah diformat', () => {
    render(<BadgeVarian hpp={150000} />);
    expect(screen.getByLabelText(/SKU Varian \(gabungan\) — HPP Rp 150\.000/)).toBeInTheDocument();
  });

  it('memberi tahu bila HPP belum dihitung', () => {
    render(<BadgeVarian hpp={0} />);
    expect(screen.getByLabelText(/HPP belum dihitung/)).toBeInTheDocument();
  });

  it('tetap aman bila hpp undefined', () => {
    render(<BadgeVarian />);
    expect(screen.getByLabelText(/HPP belum dihitung/)).toBeInTheDocument();
  });

  it('mode ringkas tidak menulis kata "Varian"', () => {
    render(<BadgeVarian hpp={5000} ringkas />);
    expect(screen.queryByText(/Varian/)).toBeNull();
  });
});
