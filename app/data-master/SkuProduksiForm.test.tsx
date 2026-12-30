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

  it('mode ubah tidak memblokir walau cek-duplikat menyatakan kode dipakai (kode sendiri diabaikan)', async () => {
    // Server menerima ?abaikan=<id SKU yang diubah> sehingga kode milik SKU itu
    // sendiri tidak dianggap bentrok — balasan normalnya tersedia: true.
    stubFetch((url) => {
      if (url.includes('/cek-duplikat')) {
        const abaikan = url.includes('abaikan=sku-1');
        return {
          ok: true,
          json: async () => (abaikan
            ? { tersedia: true, konflik: null, mirip: [], saran: [] }
            : { tersedia: false, konflik: { sku: 'LM-1', nama: 'Lemari' }, mirip: [], saran: ['LM-1-SET'] }),
        };
      }
      return null;
    });

    render(<SkuProduksiForm tokoList={tokoList} editId="sku-1" onSelesai={vi.fn()} onBatal={vi.fn()} />);
    await screen.findByText('✏️ Ubah SKU Produksi');

    fireEvent.change(screen.getByPlaceholderText('cth: LM-WASTAFEL'), { target: { value: 'LM-1' } });
    fireEvent.change(screen.getByPlaceholderText('cth: Lemari Portable Wastafel'), { target: { value: 'Lemari' } });

    // Tunggu cek-duplikat selesai dulu (selama masih berjalan, simpan memang ditahan).
    await waitFor(() => {
      expect(screen.queryByText(/Memeriksa kode/)).toBeNull();
    });

    // Komponen belum ada -> tetap kena validasi HPP, bukan validasi duplikat.
    fireEvent.click(screen.getByRole('button', { name: /Simpan Perubahan/ }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Isi minimal satu komponen');
    });
    expect(screen.queryByText(/sudah dipakai/)).toBeNull();
  });

  it('memuat identitas SKU existing lewat endpoint satu SKU saat mode ubah', async () => {
    const fn = stubFetch((url) => {
      if (url.includes('/api/sku-master?cek=')) {
        return {
          ok: true,
          json: async () => ({
            id: 'sku-1', sku: 'LM-WASTAFEL', nama: 'Lemari Portable Wastafel',
            kategori: 'Furnitur', satuan: 'pcs', hargaJual: 750000,
          }),
        };
      }
      return null;
    });

    render(<SkuProduksiForm tokoList={tokoList} editId="sku-1" onSelesai={vi.fn()} onBatal={vi.fn()} />);

    await waitFor(() => {
      expect((screen.getByPlaceholderText('cth: LM-WASTAFEL') as HTMLInputElement).value).toBe('LM-WASTAFEL');
    });
    expect((screen.getByPlaceholderText('cth: Lemari Portable Wastafel') as HTMLInputElement).value)
      .toBe('Lemari Portable Wastafel');
    expect((screen.getByPlaceholderText('cth: Furnitur') as HTMLInputElement).value).toBe('Furnitur');

    // Endpoint lama (seluruh katalog) tidak dipakai lagi untuk identitas.
    const dipakai = fn.mock.calls.map(c => String(c[0]));
    expect(dipakai.some(u => u.includes('/api/sku-master?cek=sku-1'))).toBe(true);
  });

  it('menampilkan pesan bila SKU yang diubah tidak bisa dimuat', async () => {
    stubFetch((url) => {
      if (url.includes('/api/sku-master?cek=')) {
        return { ok: false, json: async () => ({ error: 'SKU tidak ditemukan' }) };
      }
      return null;
    });

    render(<SkuProduksiForm tokoList={tokoList} editId="sku-x" onSelesai={vi.fn()} onBatal={vi.fn()} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('SKU tidak ditemukan');
  });

  it('mode ubah menolak kode milik SKU lain (bentrok tetap dicek)', async () => {
    stubFetch((url) => {
      if (url.includes('/cek-duplikat')) {
        return {
          ok: true,
          json: async () => ({ tersedia: false, konflik: { sku: 'LM-2', nama: 'Lemari Lain' }, mirip: [], saran: [] }),
        };
      }
      if (url.includes('/api/sku-master?cek=')) {
        return { ok: true, json: async () => ({ id: 'sku-1', sku: 'LM-1', nama: 'Lemari', kategori: '', satuan: 'pcs', hargaJual: 0 }) };
      }
      return null;
    });

    render(<SkuProduksiForm tokoList={tokoList} editId="sku-1" onSelesai={vi.fn()} onBatal={vi.fn()} />);
    await waitFor(() => {
      expect((screen.getByPlaceholderText('cth: LM-WASTAFEL') as HTMLInputElement).value).toBe('LM-1');
    });

    fireEvent.change(screen.getByPlaceholderText('cth: LM-WASTAFEL'), { target: { value: 'LM-2' } });
    fireEvent.change(screen.getByPlaceholderText('cth: Lemari Portable Wastafel'), { target: { value: 'Lemari' } });
    // Isi satu komponen supaya validasi HPP lolos dan pesan bentrok yang muncul.
    const harga = screen.getAllByPlaceholderText('Harga/pcs');
    fireEvent.change(harga[0], { target: { value: '100000' } });

    // Tunggu debounce cek-duplikat selesai (kalau belum, simpan memang ditahan).
    expect(await screen.findByText(/Sudah dipakai: LM-2/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Simpan Perubahan/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('sudah dipakai');
  });

  it('menahan simpan selama kode SKU masih diperiksa', async () => {
    stubFetch(() => null);
    render(<SkuProduksiForm tokoList={tokoList} onSelesai={vi.fn()} onBatal={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText('cth: LM-WASTAFEL'), { target: { value: 'LM-BARU' } });
    fireEvent.change(screen.getByPlaceholderText('cth: Lemari Portable Wastafel'), { target: { value: 'Lemari' } });
    const harga = screen.getAllByPlaceholderText('Harga/pcs');
    fireEvent.change(harga[0], { target: { value: '100000' } });

    // Sumite tepat setelah mengetik: cek-duplikat masih berjalan (debounce 400 ms).
    fireEvent.click(screen.getByRole('button', { name: /Simpan SKU Produksi/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('masih diperiksa');
  });
});
