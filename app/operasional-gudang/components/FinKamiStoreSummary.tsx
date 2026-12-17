'use client';

import { FinKamiEstimate } from '@/app/components/FinKamiEstimate';
import React, { useEffect, useState } from 'react';
import type { summarizeFinKamiStores } from '@/app/lib/finKamiStoreSummary';

type Summary = { stores: ReturnType<typeof summarizeFinKamiStores>; attemptedAt: string; lastSuccess?: string; incomplete: boolean };

export function FinKamiStoreSummary() {
  const [summary, setSummary] = useState<Summary>();
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const res = await fetch('/api/finkami/warehouse-summary', { cache: 'no-store', signal: controller.signal });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error);
        setSummary(body);
        setError('');
      } catch (e) {
        if (!controller.signal.aborted) setError((e instanceof Error && e.message) || 'Ringkasan tidak dapat dimuat.');
      }
    };
    void load();
    const timer = setInterval(load, 60_000);
    return () => { clearInterval(timer); controller.abort(); };
  }, []);
  return <section className="my-3 space-y-2 rounded-xl border p-3">
    <h3 className="font-semibold">Pesanan FinKami per toko</h3>
    <p className="text-sm">Hari ini dan kemarin (WIB). Resi bukan syarat untuk masuk hitungan Perlu Dikirim.</p>
    {error && <p role="status">{error}{summary && ' Menampilkan ringkasan terakhir.'}</p>}
    {!error && !summary && <p>Memuat ringkasan…</p>}
    {summary && <>
      <p className="text-sm">Percobaan sinkronisasi terakhir: {new Date(summary.attemptedAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB</p>
      {summary.lastSuccess && <p>Sinkronisasi berhasil terbaru: {new Date(summary.lastSuccess).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB</p>}
      {summary.incomplete && <p role="status">Cakupan belum lengkap: penarikan daftar toko gagal atau ada sumber yang belum dipetakan ke Master Toko akun ini.</p>}
      {!summary.stores.length && <p>Belum ada toko terpetakan dalam hasil polling.</p>}
      {!!summary.stores.length && <ul aria-label="Ringkasan toko FinKami" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {summary.stores.map(store => {
          const brand = store.marketplace.toLowerCase().replace(/[^a-z]/g, '');
          const accent = brand === 'shopee' ? 'bg-orange-100 text-orange-900' : brand === 'tiktok' || brand === 'tiktokshop' ? 'bg-slate-800 text-white' : brand === 'lazada' ? 'bg-blue-100 text-blue-900' : brand === 'tokopedia' ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-100 text-slate-800';
          return <li key={store.storeId} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
            <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${accent}`}>{store.marketplace}</span>
            <h4 className="mt-2 break-words font-semibold text-slate-800">{store.name}</h4>
            <dl className="my-3 grid grid-cols-2 gap-2">
              <div className="rounded-lg bg-slate-50 p-2"><dt className="text-xs text-slate-600">Total pesanan</dt><dd className="text-xl font-bold tabular-nums text-slate-800">{store.incomplete ? '—' : store.total}</dd></div>
              <div className="rounded-lg bg-amber-50 p-2"><dt className="text-xs text-amber-900">Perlu Dikirim</dt><dd className="text-xl font-bold tabular-nums text-amber-900">{store.incomplete ? '—' : store.ready}</dd></div>
            </dl>
            <p className={`text-xs font-medium ${store.incomplete || store.conflicts ? 'text-amber-900' : 'text-emerald-800'}`}>
              {store.incomplete ? 'Data belum lengkap atau tidak segar' : store.conflicts ? `${store.conflicts} pesanan beda status siap kirim` : 'Data lengkap'}
            </p>
          </li>;
        })}
      </ul>}
    </>}
    {summary && <FinKamiEstimate warehouse />}
  </section>;
}
