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
      {!!summary.stores.length && <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead><tr>{['Marketplace', 'Toko', 'Total pesanan', 'Perlu Dikirim', 'Status data'].map(label => <th key={label} scope="col" className="p-2">{label}</th>)}</tr></thead>
        <tbody>{summary.stores.map(store => <tr key={store.storeId} className="border-t">
          <td className="p-2">{store.marketplace}</td><td className="p-2">{store.name}</td>
          <td className="p-2">{store.incomplete ? '—' : store.total}</td><td className="p-2 font-semibold">{store.incomplete ? '—' : store.ready}</td>
          <td className="p-2">{store.incomplete ? 'Data belum lengkap atau tidak segar' : store.conflicts ? `${store.conflicts} pesanan beda status siap kirim` : 'Lengkap'}</td>
        </tr>)}</tbody>
      </table></div>}
    </>}
    {summary && <FinKamiEstimate warehouse />}
  </section>;
}
