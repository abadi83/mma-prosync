'use client';

import { useState } from 'react';
import { suggestStores, type ErpStore, type FinKamiStore } from '@/app/lib/finKamiStores';

export function FinKamiMappings() {
  const [data, setData] = useState<{ stores: (FinKamiStore & { target: ErpStore | null })[]; master: ErpStore[] }>();
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function load() {
    const res = await fetch('/api/finkami/stores', { cache: 'no-store' });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || 'Daftar toko gagal dimuat.');
    setData(body);
  }
  async function run(sourceId?: string, targetId?: string) {
    setBusy(true); setMessage('');
    try {
      if (sourceId) {
        const res = await fetch('/api/finkami/stores', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sourceId, targetId }) });
        if (!res.ok) throw new Error((await res.json()).error || 'Pemetaan gagal disimpan.');
        setMessage('Pemetaan tersimpan.');
      }
      await load();
      setChoices({});
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Gagal memproses daftar toko.'); }
    finally { setBusy(false); }
  }
  return <section className="mt-6 space-y-3 border-t pt-4">
    <h3 className="font-semibold">Pemetaan toko FinKami</h3>
    <p className="text-sm text-slate-600">Saran nama hanya berlaku dalam marketplace yang sama. Pilih dan simpan pasangan setelah memastikan tokonya benar.</p>
    <button type="button" disabled={busy} onClick={() => run()} className="rounded-lg border px-3 py-2 text-sm">Muat Ulang Daftar Toko</button>
    {message && <p role="status" className="text-sm">{message}</p>}
    {data?.stores.length === 0 && <p className="text-sm">Tidak ada toko FinKami.</p>}
    {data?.stores.map(source => {
      const ranked = suggestStores(source, data.master);
      const top = ranked[0];
      const clear = top && top.score >= 0.75 && (!ranked[1] || top.score - ranked[1].score >= 0.08);
      const selected = choices[source.id] ?? source.target?.id ?? '';
      return <div className="space-y-2 rounded-xl border p-3 text-sm" key={source.id}>
        <p className="font-semibold">{source.name} · {source.marketplace}</p>
        <p>{source.target ? `Terpetakan: ${source.target.nama}` : 'Belum dipetakan'}</p>
        {clear && !source.target && <p>Saran: {top.store.nama} <button type="button" disabled={busy} className="underline" onClick={() => setChoices(prev => ({ ...prev, [source.id]: top.store.id }))}>Pilih saran</button></p>}
        {ranked.length ? <div className="flex flex-wrap gap-2">
          <select aria-label={`Toko ERP untuk ${source.name}`} disabled={busy} value={selected} onChange={e => setChoices(prev => ({ ...prev, [source.id]: e.target.value }))} className="rounded-lg border p-2">
            <option value="">Pilih dari Master Toko</option>
            {ranked.map(({ store }) => <option key={store.id} value={store.id}>{store.nama}</option>)}
          </select>
          <button type="button" disabled={busy || !selected || selected === source.target?.id} onClick={() => run(source.id, selected)} className="rounded-lg bg-brand-500 px-3 py-2 text-white disabled:opacity-50">Simpan pasangan</button>
        </div> : <p>Tidak ada pilihan Master Toko untuk marketplace ini.</p>}
      </div>;
    })}
  </section>;
}
