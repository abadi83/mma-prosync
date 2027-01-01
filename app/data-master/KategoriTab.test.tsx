import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { KategoriTab } from './KategoriTab';

const RESMI = [
  { id: 'k1', kode: 'K01', nama: 'Material Dasar', urutan: 1, sub: [{ id: 's1', kode: 'K01-01', nama: 'Semen', urutan: 1 }] },
  { id: 'k2', kode: 'K07', nama: 'Listrik dan Lampu', urutan: 2, sub: [] },
];
const MENTAH = [
  { nama: 'TOOLS', jumlahSku: 953 },
  { nama: 'WATERING', jumlahSku: 541 },
];

function stubFetch() {
  const fn = vi.fn(async (input: any, init?: any) => {
    const url = String(input);
    if (url.includes('mentah=1')) return Response.json(MENTAH);
    if (url.includes('/api/kategori-sub')) return Response.json(RESMI);
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

/** Ambil panggilan fetch pertama yang cocok dengan method tertentu. */
function cariPanggilan(
  fn: ReturnType<typeof stubFetch>,
  method: string,
  cocok: (url: string, body: any) => boolean = () => true,
) {
  return fn.mock.calls.find(c => {
    const [input, init] = c as [any, any];
    if (init?.method !== method) return false;
    let body: any = null;
    try { body = init?.body ? JSON.parse(String(init.body)) : null; } catch { body = null; }
    return cocok(String(input), body);
  }) as [any, any] | undefined;
}

describe('KategoriTab', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('menampilkan kategori resmi (badge merah) dan kategori mentah', async () => {
    stubFetch();
    render(<KategoriTab />);

    // Kategori resmi tampil dengan badge "Resmi".
    expect(await screen.findByText('Material Dasar')).toBeInTheDocument();
    expect(screen.getAllByText('● Resmi').length).toBeGreaterThanOrEqual(1);
    // Sub kategori tampil.
    expect(screen.getByText('Semen')).toBeInTheDocument();

    // Kategori mentah tampil dengan jumlah SKU.
    expect(await screen.findByText('TOOLS')).toBeInTheDocument();
    expect(screen.getByText('WATERING')).toBeInTheDocument();
  });

  it('menambah kategori baru lewat tombol + Tambah Kategori', async () => {
    const fn = stubFetch();
    render(<KategoriTab />);
    await screen.findByText('Material Dasar');

    fireEvent.click(screen.getByRole('button', { name: '+ Tambah Kategori' }));
    fireEvent.change(screen.getByPlaceholderText('Nama kategori, mis. TOOLS'), { target: { value: 'TOOLS' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));

    await waitFor(() => {
      const post = cariPanggilan(fn, 'POST', (_u, b) => b?.nama === 'TOOLS');
      expect(post).toBeTruthy();
    });
  });

  it('mendaftarkan kategori mentah lewat tombol Daftarkan', async () => {
    const fn = stubFetch();
    render(<KategoriTab />);
    await screen.findByText('TOOLS');

    const buttons = screen.getAllByRole('button', { name: 'Daftarkan' });
    fireEvent.click(buttons[0]);

    await waitFor(() => {
      const post = cariPanggilan(fn, 'POST', (_u, b) => b?.nama === 'TOOLS');
      expect(post).toBeTruthy();
    });
  });

  it('menghapus kategori lewat tombol 🗑️ lalu konfirmasi', async () => {
    const fn = stubFetch();
    render(<KategoriTab />);
    await screen.findByText('Material Dasar');

    fireEvent.click(screen.getAllByTitle('Hapus kategori')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Hapus' }));

    await waitFor(() => {
      const del = cariPanggilan(fn, 'DELETE', url => url.includes('id=k1'));
      expect(del).toBeTruthy();
    });
  });
});
