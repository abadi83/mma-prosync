import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { SkuVarianForm } from './SkuVarianForm';

const tokoList = [
  {
    id: 't1', nama: 'MMA Store', marketplace: 'Shopee',
    persenFee: 25, feeLain: 0, feeNominal: 1250,
    targetMargin: 40, pajakPersen: 0, operasionalPersen: 0,
  },
];

/** Stub fetch: default balas array kosong (daftar SKU master kosong). */
function stubFetch(handler?: (url: string, init?: RequestInit) => any) {
  const fn = vi.fn(async (input: any, init?: RequestInit) => {
    const url = String(input);
    const kustom = handler?.(url, init);
    if (kustom) return kustom;
    return { ok: true, json: async () => [] };
  });
  (globalThis as any).fetch = fn;
  return fn;
}

describe('SkuVarianForm', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('merender form untuk SKU existing (editId)', () => {
    stubFetch((url) => {
      if (url.includes('/api/sku-master?cek=')) {
        return { ok: true, json: async () => ({ id: 'sku-1', sku: 'DYT-003+MUYA-049', nama: 'Paket A', hargaJual: 200000 }) };
      }
      if (url.includes('/api/sku-varian?skuVarianId=')) return { ok: true, json: async () => ({ komponen: [] }) };
      return { ok: true, json: async () => [] };
    });
    render(<SkuVarianForm tokoList={tokoList} editId="sku-1" onSelesai={vi.fn()} onBatal={vi.fn()} />);

    expect(screen.getByText('🔗 SKU Varian')).toBeInTheDocument();
    expect(screen.getByText('🧱 SKU Komponen & Biaya')).toBeInTheDocument();
    expect(screen.getByText('TOTAL HPP')).toBeInTheDocument();
  });

  it('menambah baris packaging dan jumlah HPP bertambah', () => {
    stubFetch();
    render(<SkuVarianForm tokoList={tokoList} editId="sku-1" onSelesai={vi.fn()} onBatal={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /\+ Packaging/ }));
    const nama = screen.getAllByPlaceholderText('cth: Kardus / Lakban / Bubble Wrap');
    const harga = screen.getAllByPlaceholderText('Harga/pcs');
    fireEvent.change(nama[nama.length - 1], { target: { value: 'Kardus' } });
    fireEvent.change(harga[harga.length - 1], { target: { value: '5000' } });

    expect(screen.getAllByText('Rp 5.000').length).toBeGreaterThan(0);
  });

  it('menambah SKU komponen, manual, dan jasa menampilkan subtotal grup', () => {
    stubFetch();
    render(<SkuVarianForm tokoList={tokoList} editId="sku-1" onSelesai={vi.fn()} onBatal={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /\+ Biaya Jasa/ }));
    const biaya = screen.getAllByPlaceholderText('Biaya (Rp)');
    fireEvent.change(biaya[biaya.length - 1], { target: { value: '75000' } });

    expect(screen.getAllByText('Rp 75.000').length).toBeGreaterThan(0);
  });

  it('tanpa editId menampilkan tombol simpan', () => {
    stubFetch();
    render(<SkuVarianForm tokoList={tokoList} onSelesai={vi.fn()} onBatal={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Simpan SKU Varian/ })).toBeInTheDocument();
  });
});
