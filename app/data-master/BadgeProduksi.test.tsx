import React from 'react';
import { render, screen } from '@testing-library/react';
import { BadgeProduksi } from './BadgeProduksi';

describe('BadgeProduksi — penanda SKU produksi di Daftar SKU', () => {
  it('menampilkan tulisan "Produksi" (bukan sekadar emoji)', () => {
    render(<BadgeProduksi hpp={120000} />);
    expect(screen.getByText(/Produksi/)).toBeInTheDocument();
  });

  it('judul badge memuat HPP yang sudah diformat', () => {
    render(<BadgeProduksi hpp={120000} />);
    expect(screen.getByLabelText(/SKU produksi \(rakitan\) — HPP Rp 120\.000/)).toBeInTheDocument();
  });

  it('memberi tahu bila HPP belum dihitung', () => {
    render(<BadgeProduksi hpp={0} />);
    expect(screen.getByLabelText(/HPP belum dihitung/)).toBeInTheDocument();
  });

  it('tetap aman bila hpp undefined', () => {
    render(<BadgeProduksi />);
    expect(screen.getByLabelText(/HPP belum dihitung/)).toBeInTheDocument();
  });

  it('mode ringkas tidak menulis kata "Produksi" (hemat kolom kode)', () => {
    render(<BadgeProduksi hpp={5000} ringkas />);
    expect(screen.queryByText(/Produksi/)).toBeNull();
    // Tetap punya judul agar bisa dikenali lewat tooltip.
    expect(screen.getByLabelText(/SKU produksi \(rakitan\)/)).toBeInTheDocument();
  });
});
