'use client';

import { useState } from 'react';
import { useSkus } from '@/app/context/SkuContext';
import { pilot, previewHpp, readFinKamiPages } from '@/app/lib/finKamiPreview';

import { loadPayoutRange, type FinKamiDay } from '@/app/lib/finKamiRange';

type Match = { noPesanan: string; marketplace: string; tokoNama: string; tanggal: string };
const rupiah = (n: number) => `Rp ${n.toLocaleString('id-ID')}`;

export function FinKamiPreview() {
  const { skus } = useSkus();
  const [files, setFiles] = useState<File[]>([]);
  const [result, setResult] = useState<{ batch: ReturnType<typeof readFinKamiPages>; matches: Match[]; dates: string[]; target: typeof pilot }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [progress, setProgress] = useState('');
  const [storeId, setStoreId] = useState(pilot.id);
  const [stores, setStores] = useState<{ id: string; name: string; target: { nama: string; marketplace: string } | null }[]>([]);
  async function loadStores() {
    setBusy(true); setError('');
    try {
      const res = await fetch('/api/finkami/stores', { cache: 'no-store' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Daftar toko gagal dimuat.');
      setStores(body.stores);
      setStoreId(pilot.id);
      setResult(undefined);
    } catch (e) { setError(e instanceof Error ? e.message : 'Daftar toko gagal dimuat.'); }
    finally { setBusy(false); }
  }

  async function preview(source: 'api' | 'files') {
    setBusy(true); setError(''); setResult(undefined);
    try {
      let batch: ReturnType<typeof readFinKamiPages>;
      let target = pilot;
      let dates: string[] = [];
      if (source === 'api') {
        const period = await loadPayoutRange(from, to || from, storeId, async date => {
          setProgress(`Mengambil Tanggal Dilepas ${date}…`);
          const res = await fetch(`/api/finkami/preview?${new URLSearchParams({ date, storeId })}`, { cache: 'no-store' });
          const body = await res.json();
          if (!res.ok) throw new Error(body?.error || 'Gagal mengambil data FinKami.');
          return body as FinKamiDay;
        });
        ({ batch, dates, target } = period);
      } else {
        if (files.some(f => f.size > 5 * 1024 * 1024)) throw new Error('Maksimal 5 MB per file JSON.');
        batch = readFinKamiPages(await Promise.all(files.map(f => f.text())));
      }
      setProgress('Mencocokkan pesanan dengan ERP…');
      const matches: Match[] = [];
      for (let i = 0; i < batch.orders.length; i += 50) {
        const params = new URLSearchParams({ view: 'lookup' });
        batch.orders.slice(i, i + 50).forEach(o => params.append('id', o.id));
        const res = await fetch(`/api/marketplace-orders?${params}`, { cache: 'no-store' });
        if (!res.ok) throw new Error('Tidak bisa memeriksa pesanan di ERP. Coba lagi.');
        const data = await res.json();
        if (!Array.isArray(data)) throw new Error('Respons pencocokan ERP tidak valid.');
        matches.push(...data);
      }
      setResult({ batch, matches, dates, target });
    } catch (e) {
      setError(e instanceof SyntaxError ? 'File atau respons bukan JSON yang valid.' : e instanceof Error ? e.message : 'Pratinjau gagal.');
    } finally { setBusy(false); setProgress(''); }
  }

  const master = new Map(skus.map(s => [s.sku.trim(), s.hargaBaru]));
  const rows = result?.batch.orders.map(o => {
    const matches = result.matches.filter(m => m.noPesanan === o.id);
    const status = !matches.length ? 'Belum ada di ERP' : matches.length !== 1 || matches.some(m => m.marketplace !== result.target.marketplace || m.tokoNama !== result.target.toko)
      ? 'Konflik toko/marketplace' : matches[0].tanggal !== o.date ? `Tanggal ERP berbeda (${matches[0].tanggal || 'kosong'})` : 'Sudah tercatat';
    return { ...o, status, hpp: previewHpp(o, master) };
  });
  const sum = (field: 'amount' | 'fees' | 'income') => rows?.reduce((s, r) => s + r[field], 0) ?? 0;
  return (
    <section className="mt-4 rounded-2xl border border-brand-100 bg-white p-4">
      <h3 className="text-sm font-bold text-slate-700">Pratinjau Impor FinKami</h3>
      <p className="mt-1 text-xs text-slate-600">Ambil data untuk toko yang sudah dipetakan. Cadangan JSON tetap khusus Shopee / Mitra Mulia Abadi. Pratinjau tidak menyimpan pesanan atau mengubah laporan.</p>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs font-semibold">Toko FinKami
          <select value={storeId} disabled={busy} className="rounded-lg border px-2 py-1" onChange={e => { setStoreId(e.target.value); setResult(undefined); }}>
            <option value={pilot.id}>{stores.find(s => s.id === pilot.id)?.target?.nama ?? pilot.toko} · {pilot.marketplace}</option>
            {stores.filter(s => s.id !== pilot.id && s.target).map(s => <option key={s.id} value={s.id}>{s.name} → {s.target?.nama} · {s.target?.marketplace}</option>)}
          </select>
        </label>
        <button type="button" disabled={busy} onClick={loadStores} className="rounded-lg border px-2 py-1 text-xs">Muat Toko Terpetakan</button>
        <label className="flex flex-col gap-1 text-xs font-semibold">Dari Tanggal Dilepas
          <input type="date" className="rounded-lg border px-2 py-1" value={from} disabled={busy} onChange={e => { setFrom(e.target.value); setResult(undefined); }} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold">Sampai Tanggal Dilepas
          <input type="date" className="rounded-lg border px-2 py-1" value={to} min={from || undefined} disabled={busy} onChange={e => { setTo(e.target.value); setResult(undefined); }} />
        </label>
        <button type="button" onClick={() => preview('api')} disabled={busy || !from} className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Ambil dari FinKami</button>
        <span className="text-xs text-slate-500">Admin ERP · Maks. 7 hari per toko. Kosongkan tanggal akhir untuk 1 hari.</span>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input aria-label="Halaman JSON FinKami" type="file" accept=".json,application/json" multiple disabled={busy} className="max-w-full text-sm" onChange={e => { setFiles(Array.from(e.target.files ?? [])); setResult(undefined); setError(''); }} />
        <button type="button" onClick={() => preview('files')} disabled={busy || !files.length} className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Memeriksa…' : 'Tampilkan Pratinjau'}</button>
      </div>
      {busy && progress && <p role="status" className="mt-2 text-sm text-slate-600">{progress}</p>}
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      {result && rows && <div className="mt-3 text-sm text-slate-700">
        <p role="status">{result.target.marketplace} / {result.target.toko} · Tanggal Dilepas: {result.batch.from} – {result.batch.to}. {rows.length} pesanan; {result.batch.skipped} baris tidak memenuhi kriteria pesanan cair.</p>
        <p>Total periode: Omzet {rupiah(sum('amount'))} · Fee {rupiah(sum('fees'))} · Penghasilan FinKami {rupiah(sum('income'))}</p>
        <p>{rows.filter(r => r.status === 'Sudah tercatat').length} sudah tercatat · {rows.filter(r => r.status === 'Belum ada di ERP').length} belum ada · {rows.filter(r => r.status.startsWith('Konflik') || r.status.startsWith('Tanggal')).length} perlu diperiksa · {rows.filter(r => r.hpp.total === null).length} HPP belum lengkap</p>
        <p className="text-xs text-slate-500">Penghasilan FinKami bukan laba ERP. HPP di bawah memakai Master SKU ERP.</p>
        {result.dates.length > 0 && <div className="mt-2 overflow-auto">
          <table className="w-full text-left text-xs">
            <caption className="text-left font-semibold">Ringkasan harian</caption>
            <thead><tr>{['Tanggal Dilepas', 'Pesanan', 'Omzet', 'Fee', 'Penghasilan FinKami'].map(h => <th scope="col" key={h} className="p-2">{h}</th>)}</tr></thead>
            <tbody>{result.dates.map(day => {
              const daily = rows.filter(r => r.date === day);
              const total = (field: 'amount' | 'fees' | 'income') => rupiah(daily.reduce((n, r) => n + r[field], 0));
              return <tr key={day} className="border-t"><td className="p-2">{day}</td><td className="p-2">{daily.length}</td><td className="p-2">{total('amount')}</td><td className="p-2">{total('fees')}</td><td className="p-2">{total('income')}</td></tr>;
            })}</tbody>
          </table>
        </div>}
        <div className="mt-2 max-h-96 overflow-auto">
          <table className="w-full text-left text-xs">
            <thead><tr>{['No. Pesanan', 'Tanggal Dilepas', 'Status ERP', 'HPP ERP'].map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead>
            <tbody>{rows.map(r => <tr key={r.id} className="border-t"><td className="p-2">{r.id}</td><td className="p-2">{r.date}</td><td className="p-2">{r.status}</td><td className="p-2">{r.hpp.total === null ? r.hpp.missing.join(', ') : rupiah(r.hpp.total)}</td></tr>)}</tbody>
          </table>
        </div>
      </div>}
    </section>
  );
}
