import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LabelSkuProduksi, PanelKomponenProduksi, useKomponenProduksi } from './SkuProduksiInfo';

const KOMPONEN = [
  { id: 'k1', tipe: 'bahan_master', komponenSkuId: 's1', komponenSku: 'KAYU-3MM', komponenNama: 'Kayu Triplex 3mm', namaBebas: '', nama: 'Kayu Triplex 3mm', qty: 2, hargaSatuan: 50000, subtotal: 100000, satuan: 'pcs' },
  { id: 'k2', tipe: 'jasa', komponenSkuId: null, komponenSku: '', komponenNama: '', namaBebas: 'Pengecatan', nama: 'Pengecatan', qty: 1, hargaSatuan: 25000, subtotal: 25000, satuan: 'jasa' },
];

/** Ganti fetch global agar tidak menyentuh jaringan pada test. */
function stubFetch(payload: any, ok = true) {
  const fn = vi.fn(async () => ({ ok, json: async () => payload }) as any);
  vi.stubGlobal('fetch', fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe('LabelSkuProduksi — penanda hitam tulisan putih', () => {
  it('memakai latar hitam dan tulisan putih', () => {
    render(<LabelSkuProduksi hpp={125000} />);
    const label = screen.getByText(/SKU Produksi/);
    expect(label.className).toContain('bg-black');
    expect(label.className).toContain('text-white');
  });

  it('judul label memuat HPP terformat', () => {
    render(<LabelSkuProduksi hpp={125000} />);
    expect(screen.getByTitle(/SKU produksi \(rakitan\) — HPP Rp 125\.000/)).toBeInTheDocument();
  });

  it('tetap aman bila hpp tidak dikirim', () => {
    render(<LabelSkuProduksi />);
    expect(screen.getByTitle(/HPP belum dihitung/)).toBeInTheDocument();
  });
});

describe('useKomponenProduksi', () => {
  function Probe({ aktif = true }: { aktif?: boolean }) {
    const { komponen, totalHpp, memuat } = useKomponenProduksi('sku-1', aktif);
    return <p>{memuat ? 'memuat' : `${komponen.length} komponen · ${totalHpp}`}</p>;
  }

  it('memuat komponen + total HPP dari API', async () => {
    stubFetch({ komponen: KOMPONEN, totalHpp: 125000 });
    render(<Probe />);
    await waitFor(() => expect(screen.getByText('2 komponen · 125000')).toBeInTheDocument());
  });

  it('tidak memanggil API saat aktif=false', () => {
    const fetchFn = stubFetch({ komponen: [], totalHpp: 0 });
    render(<Probe aktif={false} />);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(screen.getByText('0 komponen · 0')).toBeInTheDocument();
  });
});

describe('PanelKomponenProduksi', () => {
  it('menampilkan bahan master & jasa beserta subtotal', async () => {
    stubFetch({ komponen: KOMPONEN, totalHpp: 125000 });
    render(<PanelKomponenProduksi skuOlahanId="sku-1" />);
    expect(await screen.findByText('Kayu Triplex 3mm')).toBeInTheDocument();
    expect(screen.getByText('Pengecatan')).toBeInTheDocument();
    expect(screen.getByText('🔗 MASTER')).toBeInTheDocument();
    expect(screen.getByText('🔨 JASA')).toBeInTheDocument();
  });

  it('memakai HPP tersimpan bila komponen tidak bisa dimuat', async () => {
    stubFetch({ error: 'gagal' }, false);
    render(<PanelKomponenProduksi skuOlahanId="sku-1" hppCadangan={80000} />);
    expect(await screen.findByText(/Komponen tidak bisa dimuat/)).toBeInTheDocument();
    expect(screen.getAllByText('Rp 80.000').length).toBeGreaterThan(0);
  });

  it('menampilkan catatan tambahan (mis. tautan ke tab SKU Produksi)', async () => {
    stubFetch({ komponen: [], totalHpp: 0 });
    render(<PanelKomponenProduksi skuOlahanId="sku-1" catatan={<button type="button">Ubah komponen</button>} />);
    expect(await screen.findByRole('button', { name: 'Ubah komponen' })).toBeInTheDocument();
  });
});
