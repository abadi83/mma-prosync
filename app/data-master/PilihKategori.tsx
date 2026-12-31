'use client';

import React, { useState } from 'react';

/**
 * Pemilih Kategori / Sub Kategori untuk form SKU.
 *
 * - Nilai tetap berupa teks (sama seperti isian lama) — alur simpan SKU tidak berubah.
 * - Pilihan baku diambil dari master kategori & sub kategori; nilai lama yang tidak
 *   ada di daftar tetap ditampilkan supaya tidak hilang saat disimpan.
 * - "➕ Tambah Baru..." mengubah isian menjadi teks bebas (perilaku lama).
 * - Sub kategori mengikuti kategori yang dipilih: ganti kategori → sub dikosongkan.
 */
export function PilihKategori({
  label, value, kategori, opsi, onChange, placeholder = '— Pilih —', autoFocus, labelProps,
}: {
  label: string;
  value: string;
  /** Kategori terpilih (dipakai untuk menyaring sub kategori). */
  kategori?: string;
  opsi: string[];
  onChange: (nilai: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  labelProps?: React.LabelHTMLAttributes<HTMLLabelElement>;
}) {
  const [baru, setBaru] = useState(false);
  const opsiUnik = opsi.filter((o, i) => opsi.findIndex(x => x.toLowerCase() === o.toLowerCase()) === i);
  const adaDiDaftar = !value || opsiUnik.some(o => o.toLowerCase() === value.toLowerCase());
  const modeTeks = baru || !adaDiDaftar;

  const pilih = (v: string) => {
    if (v === '__custom__') { setBaru(true); onChange(''); return; }
    setBaru(false);
    onChange(v);
  };

  return (
    <label {...(labelProps || { className: 'flex flex-col gap-1' })}>
      <span className="text-xs font-semibold text-slate-600">{label}</span>
      {modeTeks ? (
        <span className="flex items-center gap-1">
          <input
            value={value}
            onChange={e => onChange(e.target.value)}
            placeholder={autoFocus ? `Tulis ${label.toLowerCase()} baru…` : placeholder}
            autoFocus={autoFocus}
            aria-label={label}
            className="min-w-0 flex-1 rounded-xl border px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none"
          />
          {opsiUnik.length > 0 && (
            <button type="button" onClick={() => { setBaru(false); onChange(''); }}
              title="Kembali memilih dari daftar"
              className="shrink-0 rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-semibold text-slate-500 hover:border-brand-300 hover:text-brand-700">
              Daftar
            </button>
          )}
        </span>
      ) : (
        <span className="flex items-center gap-1">
          <select
            aria-label={label}
            value={value}
            onChange={e => pilih(e.target.value)}
            className="min-w-0 flex-1 rounded-xl border px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none"
          >
            <option value="">{kategori !== undefined && !kategori ? '— Pilih kategori dulu —' : placeholder}</option>
            {opsiUnik.map(o => <option key={o} value={o}>{o}</option>)}
            <option value="__custom__">➕ Tambah Baru...</option>
          </select>
          {value && (
            <button type="button" onClick={() => onChange('')} aria-label={`Kosongkan ${label}`}
              title={`Kosongkan ${label}`}
              className="shrink-0 rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-semibold text-slate-400 hover:border-red-300 hover:text-red-600">
              ✕
            </button>
          )}
        </span>
      )}
    </label>
  );
}
