import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { SkuProvider, type SkuItem } from '@/app/context/SkuContext';
import { SkuTab } from './SkuTab';
import { mintaUbahSku } from './bukaUbahSku';

const SKU_A: SkuItem = {
  id: 'id-a', sku: 'SKU-A', nama: 'Produk A', grade: 'A', kodeSupplierVarian: '', statusEditGambar: '', statusUploadToko: '',
  supplier: '', kategori: '', satuan: 'pcs', hargaModalLama: 10000, hargaBaru: 10000, hargaJual: 15000,
  diskonPersen: 0, hargaDiskon: 0, stok: 5, minStok: 1, aktif: 1, perubahanHargaBeli: '',
  videoKonten: false, gambarToko: '', paketBesar: false, parentSku: '', tipeStok: 'mandiri',
};
const SKU_B: SkuItem = {
  ...SKU_A, id: 'id-b', sku: 'SKU-B', nama: 'Produk B', hargaJual: 20000,
};
/** SKU yang belum dimuat ke daftar — harus diambil lewat ?cek=<id>. */
const SKU_C: SkuItem = { ...SKU_A, id: 'id-c', sku: 'SKU-C', nama: 'Produk C' };

function stubFetch() {
  const fn = vi.fn(async (input: any) => {
    const url = String(input);
    if (url.includes('/api/sku-master/cek-duplikat')) return Response.json({ tersedia: true, konflik: null, mirip: [], saran: [] });
    if (url.includes('/api/sku-master?cek=id-c')) return Response.json(SKU_C);
    if (url.includes('/api/sku-gambar')) return Response.json({});
    if (url.includes('/api/sku-master')) return Response.json([SKU_A, SKU_B]);
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

describe('Shortcut "Edit Produk" — buka form Ubah SKU langsung', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  /** Render SkuTab dengan daftar SKU sudah termuat dari server. */
  async function renderSiap() {
    const fn = stubFetch();
    render(<SkuProvider><SkuTab /></SkuProvider>);
    // Tunggu daftar benar-benar terisi: listener "buka form" hanya ada setelah SkuTab
    // ter-mount dan datanya siap, jadi event yang dikirim terlalu dini bisa terlewat.
    await screen.findByText(/Master SKU/i);
    await screen.findByText('SKU-A');
    return fn;
  }

  it('event mintaUbahSku membuka form Ubah SKU tanpa lewat daftar', async () => {
    await renderSiap();

    act(() => { mintaUbahSku({ id: 'id-b', sku: 'SKU-B' }); });

    await waitFor(() => expect(screen.getByText(/Ubah SKU/)).toBeInTheDocument());
    // Judul form menampilkan kode SKU yang dibuka.
    expect(screen.getByTitle('SKU-B — Produk B')).toBeInTheDocument();
  });

  it('tab form awal bisa langsung diarahkan (mis. tab Harga)', async () => {
    await renderSiap();

    act(() => { mintaUbahSku({ id: 'id-b', sku: 'SKU-B', tabForm: 'harga' }); });

    const tabHarga = await screen.findByRole('tab', { name: /Harga/i });
    expect(tabHarga).toHaveAttribute('aria-selected', 'true');
  });

  it('tombol ✏️ Edit di popup Detail SKU membuka form Ubah SKU', async () => {
    await renderSiap();

    // Klik baris tabel membuka preview Detail SKU.
    fireEvent.click(screen.getByText('Produk B'));
    await waitFor(() => expect(screen.getByText(/Detail SKU/)).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Edit Produk/ }));

    await waitFor(() => expect(screen.getByText(/Ubah SKU/)).toBeInTheDocument());
    // Preview tertutup, form terbuka untuk produk yang sama.
    expect(screen.queryByText(/Detail SKU/)).toBeNull();
    expect(screen.getByTitle('SKU-B — Produk B')).toBeInTheDocument();
  });

  it('form tidak freeze walau permintaan foto menggantung: Batal & Simpan tetap aktif', async () => {
    // /api/sku-gambar tidak pernah menjawab (simulasi server lambat / koneksi putus).
    const fn = vi.fn(async (input: any) => {
      const url = String(input);
      if (url.includes('/api/sku-gambar')) return new Promise<Response>(() => {});
      if (url.includes('/api/sku-master') && !url.includes('cek-duplikat')) return Response.json([SKU_A, SKU_B]);
      return Response.json([]);
    });
    vi.stubGlobal('fetch', fn);
    render(<SkuProvider><SkuTab /></SkuProvider>);
    await screen.findByText(/Master SKU/i);

    // Buka lewat ✏️ di baris tabel (jalur yang dulu mengunci tombol).
    fireEvent.click(screen.getAllByRole('button', { name: '✏️' })[0]);
    await waitFor(() => expect(screen.getByText(/Ubah SKU/)).toBeInTheDocument());

    expect(screen.getByRole('button', { name: 'Batal' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Update' })).toBeEnabled();

    // Simpan/Update benar-benar mengirim perubahan (PUT) dan menutup form.
    fireEvent.click(screen.getByRole('button', { name: 'Update' }));
    await waitFor(() => expect(screen.queryByText(/Ubah SKU/)).toBeNull());
    expect(fn.mock.calls.some((c: any[]) => String(c[0]).includes('/api/sku-master') && c[1]?.method === 'PUT')).toBe(true);
  });

  it('SKU yang belum dimuat diambil lewat ?cek=<id> lalu form tetap terbuka', async () => {
    const fn = await renderSiap();

    act(() => { mintaUbahSku({ id: 'id-c' }); });

    await waitFor(() => expect(fn.mock.calls.some(c => String(c[0]).includes('/api/sku-master?cek=id-c'))).toBe(true));
    await waitFor(() => expect(screen.getByText(/Ubah SKU/)).toBeInTheDocument());
    expect(screen.getByTitle('SKU-C — Produk C')).toBeInTheDocument();
  });

  it('tombol ◀ ▶ memindahkan form ke SKU sebelumnya/berikutnya tanpa menutup form', async () => {
    await renderSiap();

    // Buka SKU pertama di halaman ini lewat tombol ✏️ pada baris tabel.
    const tombolEdit = screen.getAllByRole('button', { name: '✏️' });
    fireEvent.click(tombolEdit[0]);
    await waitFor(() => expect(screen.getByText(/Ubah SKU/)).toBeInTheDocument());
    const skuAwal = screen.getByText(/\(1\/2 di halaman ini\)/);

    fireEvent.click(screen.getByRole('button', { name: 'SKU berikutnya' }));

    await waitFor(() => expect(screen.queryByText(/\(1\/2 di halaman ini\)/)).toBeNull());
    expect(skuAwal).toBeInTheDocument();
    // Form tetap terbuka dan sekarang menampilkan SKU kedua.
    expect(screen.getByText(/Ubah SKU/)).toBeInTheDocument();
    expect(screen.getByText(/\(2\/2 di halaman ini\)/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'SKU berikutnya' })).toBeDisabled();
  });
});
