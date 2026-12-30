import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SkuProduksiForm } from './SkuProduksiForm';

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
    if (url.includes('/api/sku-master/cek-duplikat')) {
      return { ok: true, json: async () => ({ tersedia: true, sku: 'X', konflik: null, mirip: [], saran: [] }) };
    }
    return { ok: true, json: async () => [] };
  });
  (globalThis as any).fetch = fn;
  return fn;
}

describe('SkuProduksiForm', () => {
  it('merender form (regresi: dulu mengembalikan null sehingga form tidak tampil)', () => {
    stubFetch();
    render(<SkuProduksiForm tokoList={tokoList} onSelesai={vi.fn()} onBatal={vi.fn()} />);

    expect(screen.getByText('🔧 Tambah SKU Produksi')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('cth: LM-WASTAFEL')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('cth: Lemari Portable Wastafel')).toBeInTheDocument();
    expect(screen.getByText('🧱 Komponen Bahan & Biaya Jasa')).toBeInTheDocument();
    expect(screen.getByText('TOTAL HPP')).toBeInTheDocument();
  });

  it('menampilkan judul mode ubah saat editId diisi', async () => {
    stubFetch();
    render(<SkuProduksiForm tokoList={tokoList} editId="sku-1" onSelesai={vi.fn()} onBatal={vi.fn()} />);

    expect(await screen.findByText('✏️ Ubah SKU Produksi')).toBeInTheDocument();
    expect(screen.getByText(/Mode ubah/)).toBeInTheDocument();
  });

  it('menambah baris bahan manual dan menjumlahkan HPP', () => {
    stubFetch();
    render(<SkuProduksiForm tokoList={tokoList} onSelesai={vi.fn()} onBatal={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /\+ Bahan Manual/ }));
    const nama = screen.getAllByPlaceholderText('cth: Kayu Triplex 3mm');
    const harga = screen.getAllByPlaceholderText('Harga/pcs');
    fireEvent.change(nama[nama.length - 1], { target: { value: 'Kayu Triplex' } });
    fireEvent.change(harga[harga.length - 1], { target: { value: '20000' } });

    // Baris jasa default ikut dihitung; total = 20.000 sampai diisi.
    expect(screen.getAllByText('Rp 20.000').length).toBeGreaterThan(0);
    // Label subtotal per tipe ikut terisi.
    expect(screen.getByText('Manual (1)')).toBeInTheDocument();
  });

  it('menolak simpan bila SKU atau Nama kosong', async () => {
    stubFetch();
    render(<SkuProduksiForm tokoList={tokoList} onSelesai={vi.fn()} onBatal={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /Simpan SKU Produksi/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('SKU dan Nama wajib diisi.');
  });

  it('mode edit tidak memblokir walau kode SKU sudah dipakai sendiri', async () => {
    stubFetch((url) => {
      if (url.includes('/cek-duplikat')) {
        return {
          ok: true,
          json: async () => ({ tersedia: false, konflik: { sku: 'LM-1', nama: 'Lemari' }, mirip: [], saran: ['LM-1-SET'] }),
        };
      }
      return null;
    });

    render(<SkuProduksiForm tokoList={tokoList} editId="sku-1" onSelesai={vi.fn()} onBatal={vi.fn()} />);
    await screen.findByText('✏️ Ubah SKU Produksi');

    fireEvent.change(screen.getByPlaceholderText('cth: LM-WASTAFEL'), { target: { value: 'LM-1' } });
    fireEvent.change(screen.getByPlaceholderText('cth: Lemari Portable Wastafel'), { target: { value: 'Lemari' } });

    // Komponen belum ada -> tetap kena validasi HPP, bukan validasi duplikat.
    fireEvent.click(screen.getByRole('button', { name: /Simpan Perubahan/ }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Isi minimal satu komponen');
    });
    expect(screen.queryByText(/sudah dipakai/)).toBeNull();
  });
});
