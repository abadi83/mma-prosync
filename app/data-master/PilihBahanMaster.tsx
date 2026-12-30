'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';

export interface OpsiBahan {
  id: string;
  sku: string;
  nama: string;
  hargaBaru: number;
}

/**
 * Pemilih bahan Master SKU yang bisa DIKETIK & DICARI (bukan hanya dropdown).
 *
 * Mencari di kode SKU maupun nama (case-insensitive, semua kata harus cocok),
 * lalu memilih dengan klik atau Enter. Mendukung navigasi keyboard:
 * ↑/↓ pindah, Enter pilih, Esc tutup.
 *
 * Tetap menyimpan `id` SKU yang dipilih — bentuk data tidak berubah dari versi
 * <select> sebelumnya, hanya cara memilihnya yang lebih nyaman untuk katalog
 * besar (4700+ SKU).
 */
export function PilihBahanMaster({
  opsi,
  value,
  label,
  onPilih,
  placeholder = 'Ketik kode / nama bahan…',
  maksTampil = 30,
}: {
  opsi: OpsiBahan[];
  /** id SKU bahan yang sedang terpilih. */
  value: string;
  /** Label yang tampil saat sudah terpilih (mis. "SKU-1 · Nama"). */
  label: string;
  onPilih: (skuId: string, item: OpsiBahan | null) => void;
  placeholder?: string;
  maksTampil?: number;
}) {
  const [buka, setBuka] = useState(false);
  const [cari, setCari] = useState('');
  const [sorot, setSorot] = useState(0);
  const kotakRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Tutup saat klik di luar (tanpa mengganggu klik opsi di dalam).
  useEffect(() => {
    if (!buka) return;
    const tutup = (e: MouseEvent) => {
      if (!kotakRef.current?.contains(e.target as Node)) setBuka(false);
    };
    document.addEventListener('mousedown', tutup);
    return () => document.removeEventListener('mousedown', tutup);
  }, [buka]);

  const hasil = useMemo(() => {
    const kata = cari.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const cocok = kata.length === 0
      ? opsi
      : opsi.filter(o => {
          const teks = `${o.sku} ${o.nama}`.toLowerCase();
          return kata.every(k => teks.includes(k));
        });
    return cocok.slice(0, maksTampil);
  }, [opsi, cari, maksTampil]);

  // Sorotan direset saat daftar dibuka kembali atau kata kunci berubah.
  // (Dilakukan di handler, bukan useEffect, agar tombol ↓ langsung dari kondisi
  //  segar dan tidak "dimakan" oleh reset setelah render.)
  const bukaDaftar = () => { setSorot(0); setCari(''); setBuka(true); };

  const pilih = (o: OpsiBahan | null) => {
    onPilih(o?.id || '', o);
    setBuka(false);
    setCari('');
  };

  const tombolKeyboard = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!buka) { bukaDaftar(); return; }
      setSorot(s => Math.min(s + 1, Math.max(hasil.length - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSorot(s => Math.max(s - 1, 0));
    } else if (e.key === 'Enter') {
      if (buka && hasil[sorot]) { e.preventDefault(); pilih(hasil[sorot]); }
    } else if (e.key === 'Escape') {
      setBuka(false);
    }
  };

  return (
    <div ref={kotakRef} className="relative">
      <input
        ref={inputRef}
        role="combobox"
        aria-expanded={buka}
        aria-controls="daftar-bahan-master"
        aria-autocomplete="list"
        value={buka ? cari : label}
        onChange={e => { setCari(e.target.value); setSorot(0); if (!buka) setBuka(true); }}
        onFocus={() => { if (!buka) bukaDaftar(); }}
        onKeyDown={tombolKeyboard}
        placeholder={value ? label : placeholder}
        title={value ? label : placeholder}
        className="w-full rounded-lg border px-2 py-1 text-[11px] focus:border-brand-500 focus:outline-none"
      />
      {value && !buka && (
        <button
          type="button"
          onClick={() => { onPilih('', null); setCari(''); inputRef.current?.focus(); }}
          aria-label="Kosongkan pilihan bahan"
          className="absolute right-1 top-1/2 -translate-y-1/2 rounded bg-slate-100 px-1 text-[10px] font-bold text-slate-500 hover:bg-slate-200"
        >✕</button>
      )}
      {buka && (
        <ul
          id="daftar-bahan-master"
          role="listbox"
          className="absolute z-30 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
        >
          {hasil.length === 0 ? (
            <li className="px-2 py-2 text-[11px] text-slate-400">
              {opsi.length === 0 ? 'Belum ada bahan di Master SKU.' : 'Tidak ada bahan yang cocok.'}
            </li>
          ) : hasil.map((o, i) => (
            <li
              key={o.id}
              role="option"
              aria-selected={o.id === value}
              onMouseDown={e => { e.preventDefault(); pilih(o); }}
              onMouseEnter={() => setSorot(i)}
              className={`cursor-pointer px-2 py-1 text-[11px] ${i === sorot ? 'bg-brand-50' : ''} ${o.id === value ? 'font-semibold text-brand-700' : 'text-slate-700'}`}
            >
              <span className="font-mono text-[10px] text-brand-600">{o.sku}</span>
              <span className="mx-1 text-slate-300">·</span>
              <span>{o.nama}</span>
              {o.hargaBaru > 0 && (
                <span className="ml-1 text-[10px] text-slate-500">
                  Rp{o.hargaBaru.toLocaleString('id-ID')}
                </span>
              )}
            </li>
          ))}
          {hasil.length === 0 && opsi.length > 0 && (
            <li className="border-t border-slate-100 px-2 py-1 text-[10px] text-slate-400">
              Total {opsi.length} bahan di Master SKU
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
