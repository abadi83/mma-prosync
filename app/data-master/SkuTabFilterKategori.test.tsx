import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { SkuProvider, type SkuItem } from '@/app/context/SkuContext';
import { SkuTab } from './SkuTab';

const DASAR: SkuItem = {
  id: 'id-a', sku: 'SKU-A', nama: 'Produk A', grade: 'A', kodeSupplierVarian: '', statusEditGambar: '', statusUploadToko: '',
  supplier: '', kategori: '', satuan: 'pcs', hargaModalLama: 10000, hargaBaru: 10000, hargaJual: 15000,
  diskonPersen: 0, hargaDiskon: 0, stok: 5, minStok: 1, aktif: 1, perubahanHargaBeli: '',
  videoKonten: false, gambarToko: '', paketBesar: false, parentSku: '', tipeStok: 'mandiri',
};

const MATERIAL: SkuItem = { ...DASAR, id: 'id-m', sku: 'SKU-M', nama: 'Semen Portland', kategori: 'Material Dasar', subKategori: 'Semen' };
const LISTRIK: SkuItem = { ...DASAR, id: 'id-l', sku: 'SKU-L', nama: 'Kabel NYM', kategori: 'Listrik dan Lampu', subKategori: 'Kabel' };
/** Kategori dengan huruf kecil & spasi berlebih — harus tetap cocok dengan pilihan "Material Dasar". */
const MATERIAL_KECIL: SkuItem = { ...DASAR, id: 'id-mk', sku: 'SKU-MK', nama: 'Pasir Beton', kategori: ' material dasar ', subKategori: 'Pasir' };

function stubFetch(list: SkuItem[] = [MATERIAL, LISTRIK, MATERIAL_KECIL]) {
  const fn = vi.fn(async (input: any) => {
    const url = String(input);
    if (url.includes('/api/sku-gambar')) return Response.json({});
    if (url.includes('/api/sku-toko-listing')) return Response.json([]);
    if (url.includes('/api/sku-master')) return Response.json(list);
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

describe('Filter Kategori di Master SKU', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  async function renderSiap() {
    stubFetch();
    render(<SkuProvider><SkuTab /></SkuProvider>);
    await screen.findByText('SKU-M');
    return screen.getByLabelText('Filter kategori') as HTMLSelectElement;
  }

  it('menampilkan pilihan kategori dari data SKU secara unik & terurut', async () => {
    const select = await renderSiap();
    const opsi = Array.from(select.options).map(o => o.value);

    expect(opsi[0]).toBe('semua');
    expect(screen.getByRole('option', { name: 'Semua Kategori' })).toBeInTheDocument();
    // "material dasar" (huruf kecil, spasi berlebih) digabung jadi satu pilihan.
    expect(opsi).toEqual(['semua', 'Listrik dan Lampu', 'Material Dasar']);
  });

  it('memilih kategori menyaring tabel (tidak peka huruf besar/kecil)', async () => {
    const select = await renderSiap();

    fireEvent.change(select, { target: { value: 'Material Dasar' } });

    // Dua SKU berkategori material lolos, SKU listrik tersaring.
    expect(screen.getByText('SKU-M')).toBeInTheDocument();
    expect(screen.getByText('SKU-MK')).toBeInTheDocument();
    expect(screen.queryByText('SKU-L')).toBeNull();
    expect(screen.getByText('2 dari 3 SKU')).toBeInTheDocument();
  });

  it('kembali ke "Semua Kategori" menampilkan seluruh SKU', async () => {
    const select = await renderSiap();

    fireEvent.change(select, { target: { value: 'Listrik dan Lampu' } });
    expect(screen.queryByText('SKU-M')).toBeNull();
    expect(screen.getByText('1 dari 3 SKU')).toBeInTheDocument();

    fireEvent.change(select, { target: { value: 'semua' } });
    expect(screen.getByText('SKU-L')).toBeInTheDocument();
    expect(screen.getByText('SKU-M')).toBeInTheDocument();
    expect(screen.getByText('SKU-MK')).toBeInTheDocument();
    expect(screen.getByText('3 dari 3 SKU')).toBeInTheDocument();
  });

  it('bisa dikombinasikan dengan pencarian teks', async () => {
    const select = await renderSiap();

    fireEvent.change(select, { target: { value: 'Material Dasar' } });
    fireEvent.change(screen.getByPlaceholderText('🔍 Cari SKU / Nama...'), { target: { value: 'semen' } });

    expect(screen.getByText('SKU-M')).toBeInTheDocument();
    expect(screen.queryByText('SKU-MK')).toBeNull();
    expect(screen.getByText('1 dari 3 SKU')).toBeInTheDocument();
  });
});
