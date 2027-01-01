import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { SkuProvider } from '@/app/context/SkuContext';
import DataMasterPage from './page';

function renderWithProviders(ui: React.ReactElement) {
  return render(<SkuProvider>{ui}</SkuProvider>);
}

describe('DataMasterPage', () => {
  it('renders all 4 new tabs', () => {
    renderWithProviders(<DataMasterPage />);
    // `/sku/i` ambigu: cocok ke "SKU", "SKU Produksi", dan "Konten SKU" → pakai exact match.
    expect(screen.getByRole('tab', { name: 'SKU' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /supplier/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /toko marketplace/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /pelanggan/i })).toBeInTheDocument();
  });

  it('shows SKU tab by default with Upload Excel button', () => {
    renderWithProviders(<DataMasterPage />);
    expect(screen.getByText('📦 Master SKU')).toBeInTheDocument();
    expect(screen.getByText('📥 Upload Excel')).toBeInTheDocument();
  });

  it('switches to Toko per Marketplace', () => {
    renderWithProviders(<DataMasterPage />);
    fireEvent.click(screen.getByRole('tab', { name: /toko marketplace/i }));
    expect(screen.getByText('🏬 Toko Marketplace')).toBeInTheDocument();
  });

  it('shows Konten SKU tab', () => {
    renderWithProviders(<DataMasterPage />);
    fireEvent.click(screen.getByRole('tab', { name: /konten/i }));
    expect(screen.getByText('📸 Konten SKU')).toBeInTheDocument();
  });
});
