import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LaporanStokReport } from './LaporanStokReport';

afterEach(() => vi.unstubAllGlobals());

const mockData = {
  totalItem: 3,
  totalNilai: 500000,
  items: [
    { sku: 'KOPI-01', nama: 'Kopi', stok: 10, nilai: 200000, kategori: 'Minuman', hpp: 20000, stokMinimum: 5, selisihOpnameTerakhir: 0 },
    { sku: 'GULA-02', nama: 'Gula', stok: 20, nilai: 300000, kategori: 'Sembako', hpp: 15000, stokMinimum: 0, selisihOpnameTerakhir: -2 },
  ],
};

const CARI = '🔍 Cari SKU / nama / kategori…';
const URUT = 'Urutkan laporan stok';

/** SKU produksi untuk menguji badge & filter tipe. */
const PRODUKSI = {
  sku: 'RCK-09', nama: 'Rak Kayu', stok: 3, nilai: 900000, kategori: 'Furniture',
  hpp: 300000, stokMinimum: 1, selisihOpnameTerakhir: 0, skuProduksi: true, hppProduksi: 450000,
};

/** Nama produk sesuai urutan tampil (kolom ke-2 tiap baris). */
function urutanNama(): string[] {
  return screen.getAllByRole('row').slice(1)
    .map(tr => tr.querySelectorAll('td')[1]?.textContent || '')
    .filter(Boolean);
}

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

  it('menampilkan kolom SKU berisi kode SKU tiap produk', () => {
    render(<LaporanStokReport data={mockData} periode="Bulan Ini" />);
    expect(screen.getByRole('columnheader', { name: 'SKU' })).toBeInTheDocument();
    expect(screen.getByText('KOPI-01')).toBeInTheDocument();
    expect(screen.getByText('GULA-02')).toBeInTheDocument();
  });

  it('bisa mencari lewat kode SKU', () => {
    render(<LaporanStokReport data={mockData} periode="Bulan Ini" />);
    fireEvent.change(screen.getByPlaceholderText(CARI), { target: { value: 'gula-02' } });
    expect(screen.getByText('Gula')).toBeInTheDocument();
    expect(screen.queryByText('Kopi')).not.toBeInTheDocument();
    // Info hasil filter memakai satuan SKU.
    expect(screen.getByText(/1 dari 2 SKU/)).toBeInTheDocument();
  });

  it('bisa mencari sebagian kode SKU (case-insensitive)', () => {
    render(<LaporanStokReport data={mockData} periode="Bulan Ini" />);
    fireEvent.change(screen.getByPlaceholderText(CARI), { target: { value: 'kopi' } });
    expect(screen.getByText('Kopi')).toBeInTheDocument();
    expect(screen.queryByText('Gula')).not.toBeInTheDocument();
  });

  it('filters by search', () => {
    render(<LaporanStokReport data={mockData} periode="Bulan Ini" />);
    fireEvent.change(screen.getByPlaceholderText(CARI), {
      target: { value: 'Kopi' },
    });
    expect(screen.getByText('Kopi')).toBeInTheDocument();
    expect(screen.queryByText('Gula')).not.toBeInTheDocument();
  });

  it('memberi pesan khusus bila pencarian SKU tidak menemukan apa pun', () => {
    render(<LaporanStokReport data={mockData} periode="Bulan Ini" />);
    fireEvent.change(screen.getByPlaceholderText(CARI), { target: { value: 'ZZZ-TIDAK-ADA' } });
    expect(screen.getByText(/Tidak ada SKU yang cocok dengan filter/)).toBeInTheDocument();
  });

  it('menampilkan selisih opname terakhir per SKU', () => {
    render(<LaporanStokReport data={mockData} periode="Bulan Ini" />);
    expect(screen.getByRole('columnheader', { name: 'Selisih Opname' })).toBeInTheDocument();
    expect(screen.getByText('−2')).toBeInTheDocument();
  });

  it('menandai SKU yang stoknya di bawah minimum', () => {
    render(
      <LaporanStokReport
        data={{ ...mockData, items: [{ sku: 'X-1', nama: 'Barang X', stok: 1, nilai: 1000, kategori: 'Umum', hpp: 1000, stokMinimum: 5, selisihOpnameTerakhir: 0 }] }}
        periode="Bulan Ini"
      />,
    );
    // Kartu ringkasan "Stok Menipis" juga memuat kata ini → cari badge di baris produk.
    expect(screen.getByTitle(/Di bawah stok minimum \(5\)/)).toBeInTheDocument();
  });

  it('mengurutkan berdasarkan stok terbanyak & tersedikit', () => {
    render(<LaporanStokReport data={mockData} periode="Bulan Ini" />);
    // Urutan awal: Nama A–Z → Gula (20), Kopi (10).
    expect(urutanNama()[0]).toContain('Gula');

    fireEvent.change(screen.getByLabelText(URUT), { target: { value: 'stok-terbanyak' } });
    expect(urutanNama()[0]).toContain('Gula'); // stok 20 terbanyak

    fireEvent.change(screen.getByLabelText(URUT), { target: { value: 'stok-tersedikit' } });
    expect(urutanNama()[0]).toContain('Kopi'); // stok 10 tersedikit
  });

  it('mengurutkan berdasarkan nilai terbanyak & tersedikit', () => {
    render(<LaporanStokReport data={mockData} periode="Bulan Ini" />);

    fireEvent.change(screen.getByLabelText(URUT), { target: { value: 'nilai-terbanyak' } });
    expect(urutanNama()[0]).toContain('Gula'); // nilai 300.000

    fireEvent.change(screen.getByLabelText(URUT), { target: { value: 'nilai-tersedikit' } });
    expect(urutanNama()[0]).toContain('Kopi'); // nilai 200.000
  });

  it('menampilkan badge SKU Produksi hanya untuk SKU rakitan', () => {
    render(
      <LaporanStokReport
        data={{ ...mockData, items: [...mockData.items, PRODUKSI] }}
        periode="Bulan Ini"
      />,
    );
    // Badge dari Master SKU: tulisan "Produksi" + tooltip HPP.
    expect(screen.getByText(/Produksi/)).toBeInTheDocument();
    expect(screen.getByLabelText(/SKU produksi \(rakitan\) — HPP Rp 450\.000/)).toBeInTheDocument();
  });

  it('filter "SKU produksi" menyaring hanya SKU rakitan', () => {
    render(
      <LaporanStokReport
        data={{ ...mockData, items: [...mockData.items, PRODUKSI], totalSkuProduksi: 1 }}
        periode="Bulan Ini"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /1 SKU produksi/ }));

    expect(screen.getByText('Rak Kayu')).toBeInTheDocument();
    expect(screen.queryByText('Kopi')).not.toBeInTheDocument();
    expect(screen.queryByText('Gula')).not.toBeInTheDocument();

    // Klik lagi → kembali menampilkan semua.
    fireEvent.click(screen.getByRole('button', { name: /1 SKU produksi/ }));
    expect(screen.getByText('Kopi')).toBeInTheDocument();
  });

  it('filter "SKU biasa" menyaring hanya SKU non-produksi', () => {
    render(
      <LaporanStokReport
        data={{ ...mockData, items: [...mockData.items, PRODUKSI], totalSkuProduksi: 1 }}
        periode="Bulan Ini"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /SKU biasa/ }));
    expect(screen.queryByText('Rak Kayu')).not.toBeInTheDocument();
    expect(screen.getByText('Kopi')).toBeInTheDocument();
  });

  it('tersedia scrollbar di ATAS tabel untuk melihat kolom ke samping', () => {
    // Tangkap callback ResizeObserver agar pengukuran bisa dipicu manual.
    let measure = () => {};
    vi.stubGlobal('ResizeObserver', class {
      constructor(cb: () => void) { measure = cb; }
      observe() {}
      disconnect() {}
    });
    const { container } = render(<LaporanStokReport data={mockData} periode="Bulan Ini" />);
    const viewport = container.querySelector('table')!.parentElement!.parentElement!;
    Object.defineProperties(viewport, {
      clientWidth: { get: () => 600 },
      scrollWidth: { get: () => 900 },
    });
    act(measure);

    const atas = screen.getByRole('region', { name: 'Gulir horizontal tabel Laporan Stok' });
    // Menggeser batang atas ikut menggeser tabel.
    fireEvent.scroll(atas, { target: { scrollLeft: 200 } });
    expect(viewport.scrollLeft).toBe(200);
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
