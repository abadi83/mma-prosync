'use client';

import React, { useState } from 'react';
import type { AgregasiRow } from '@/app/context/AgregasiContext';
import { resolvePickingScan } from '@/app/lib/pickingScan';

export function PickingScanPreview({ rows }: { rows: AgregasiRow[] }) {
  const [code, setCode] = useState('');
  const [resi, setResi] = useState('');
  const [submitted, setSubmitted] = useState<{ code: string; resi: string }>();
  const result = submitted && resolvePickingScan(rows, submitted.code, submitted.resi);
  const matches = result?.matches;
  return <section className="my-3 rounded-xl border p-3">
    <h3 className="font-semibold">Preview scan picking</h3>
    <p className="mb-2 text-sm text-slate-600">Validasi data Agregasi saja. Scan ini belum mengubah status gudang.</p>
    <form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); setSubmitted({ code, resi }); }}>
      <label className="text-sm">Nomor pesanan atau resi<input className="block rounded border p-2" required value={code} onChange={e => { setCode(e.target.value); setSubmitted(undefined); }} /></label>
      <label className="text-sm">Resi pasangan (opsional)<input className="block rounded border p-2" value={resi} onChange={e => { setResi(e.target.value); setSubmitted(undefined); }} /></label>
      <button className="rounded border px-3 py-2 text-sm" type="submit">Cek scan</button>
    </form>
    {result?.error && <p role="alert" className="mt-2 text-sm text-red-700">{result.error}</p>}
    {matches && <div role="status" className="mt-2 text-sm">
      <p>Valid untuk picking: {matches[0].noPesanan} · {matches[0].noResi} · {matches[0].marketplace} / {matches[0].namaToko} · {matches[0].kurir}</p>
      <ul>{matches.map((row, index) => <li key={index}>{row.sku} × {row.kuantity}</li>)}</ul>
    </div>}
  </section>;
}
