import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { PilihBahanMaster } from './PilihBahanMaster';

const opsi = [
  { id: 'b1', sku: 'KYU-TRIPLEX', nama: 'Kayu Triplex 3mm', hargaBaru: 85000 },
  { id: 'b2', sku: 'SKR-10', nama: 'Sekrup 10mm', hargaBaru: 500 },
  { id: 'b3', sku: 'CAT-HITAM', nama: 'Cat Hitam Doff', hargaBaru: 0 },
];

function siapkan(value = '', label = '') {
  const onPilih = vi.fn();
  render(<PilihBahanMaster opsi={opsi} value={value} label={label} onPilih={onPilih} />);
  return { onPilih, input: screen.getByRole('combobox') as HTMLInputElement };
}

describe('PilihBahanMaster — bahan Master SKU bisa dicari dengan mengetik', () => {
  it('menampilkan placeholder saat belum ada pilihan', () => {
    const { input } = siapkan();
    expect(input.value).toBe('');
    expect(input.placeholder).toBe('Ketik kode / nama bahan…');
    expect(input.getAttribute('aria-expanded')).toBe('false');
  });

  it('membuka daftar saat fokus lalu menyaring berdasarkan ketikan', () => {
    const { input } = siapkan();
    fireEvent.focus(input);
    expect(screen.getAllByRole('option')).toHaveLength(3);

    fireEvent.change(input, { target: { value: 'kayu' } });
    const hasil = screen.getAllByRole('option');
    expect(hasil).toHaveLength(1);
    expect(hasil[0]).toHaveTextContent('KYU-TRIPLEX');
    expect(hasil[0]).toHaveTextContent('Kayu Triplex 3mm');
  });

  it('mencari juga lewat KODE SKU, bukan hanya nama', () => {
    const { input } = siapkan();
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'skr' } });

    const hasil = screen.getAllByRole('option');
    expect(hasil).toHaveLength(1);
    expect(hasil[0]).toHaveTextContent('Sekrup 10mm');
  });

  it('semua kata harus cocok (pencarian multi-kata)', () => {
    const { input } = siapkan();
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'kayu 3mm' } });
    expect(screen.getAllByRole('option')).toHaveLength(1);

    fireEvent.change(input, { target: { value: 'kayu 99mm' } });
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(screen.getByText('Tidak ada bahan yang cocok.')).toBeInTheDocument();
  });

  it('memilih bahan dengan klik mengirim id + data bahan', () => {
    const { input, onPilih } = siapkan();
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'kayu' } });
    fireEvent.mouseDown(screen.getAllByRole('option')[0]);

    expect(onPilih).toHaveBeenCalledWith('b1', opsi[0]);
  });

  it('memilih dengan Enter memakai hasil yang disorot', () => {
    const { input, onPilih } = siapkan();
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'sekrup' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onPilih).toHaveBeenCalledWith('b2', opsi[1]);
  });

  it('navigasi keyboard ↓ lalu Enter memilih opsi yang disorot', () => {
    const { input, onPilih } = siapkan();
    fireEvent.focus(input);
    // Fokus membuka daftar dengan sorotan di opsi pertama.
    fireEvent.keyDown(input, { key: 'ArrowDown' }); // -> opsi #2 (indeks 1)
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onPilih).toHaveBeenCalledWith('b2', opsi[1]);
  });

  it('Escape menutup daftar tanpa memilih', () => {
    const { input, onPilih } = siapkan();
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: 'Escape' });

    expect(onPilih).not.toHaveBeenCalled();
    expect(screen.queryAllByRole('option')).toHaveLength(0);
  });

  it('menampilkan label pilihan yang tersimpan saat tertutup', () => {
    const { input } = siapkan('b1', 'KYU-TRIPLEX · Kayu Triplex 3mm');
    expect(input.value).toBe('KYU-TRIPLEX · Kayu Triplex 3mm');
  });

  it('tombol ✕ mengosongkan pilihan', () => {
    const { onPilih } = siapkan('b1', 'KYU-TRIPLEX · Kayu Triplex 3mm');
    fireEvent.click(screen.getByRole('button', { name: 'Kosongkan pilihan bahan' }));
    expect(onPilih).toHaveBeenCalledWith('', null);
  });

  it('memberi tahu saat Master SKU masih kosong', () => {
    render(<PilihBahanMaster opsi={[]} value="" label="" onPilih={vi.fn()} />);
    fireEvent.focus(screen.getByRole('combobox'));
    expect(screen.getByText('Belum ada bahan di Master SKU.')).toBeInTheDocument();
  });
});
