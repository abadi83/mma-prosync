import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { PilihKategori } from './PilihKategori';

const opsi = ['Material Dasar', 'Listrik dan Lampu'];

describe('PilihKategori', () => {
  it('menampilkan pilihan dari daftar dan meneruskan nilai terpilih', () => {
    const onChange = vi.fn();
    render(<PilihKategori label="Kategori" value="" opsi={opsi} onChange={onChange} />);

    const select = screen.getByLabelText('Kategori');
    expect((select as HTMLSelectElement).value).toBe('');
    fireEvent.change(select, { target: { value: 'Listrik dan Lampu' } });
    expect(onChange).toHaveBeenCalledWith('Listrik dan Lampu');
  });

  it('nilai lama di luar daftar tetap tampil sebagai teks bebas (tidak hilang)', () => {
    const onChange = vi.fn();
    render(<PilihKategori label="Kategori" value="TOOLS" opsi={opsi} onChange={onChange} />);

    const input = screen.getByLabelText('Kategori') as HTMLInputElement;
    expect(input.value).toBe('TOOLS');
    fireEvent.change(input, { target: { value: 'TOOLS LAMA' } });
    expect(onChange).toHaveBeenCalledWith('TOOLS LAMA');
  });

  it('"➕ Tambah Baru..." beralih ke isian teks bebas', () => {
    const onChange = vi.fn();
    render(<PilihKategori label="Sub Kategori" value="" kategori="Material Dasar" opsi={['Semen']} onChange={onChange} />);

    fireEvent.change(screen.getByLabelText('Sub Kategori'), { target: { value: '__custom__' } });
    expect(onChange).toHaveBeenCalledWith('');

    // Setelah mode teks aktif, isian menerima ketikan bebas.
    const input = screen.getByLabelText('Sub Kategori') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Mortar Khusus' } });
    expect(onChange).toHaveBeenLastCalledWith('Mortar Khusus');
  });

  it('menampilkan petunjuk bila kategori belum dipilih', () => {
    render(<PilihKategori label="Sub Kategori" value="" kategori="" opsi={[]} onChange={vi.fn()} />);
    expect(screen.getByText('— Pilih kategori dulu —')).toBeInTheDocument();
  });
});
