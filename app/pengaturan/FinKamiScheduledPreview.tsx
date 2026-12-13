'use client';

import { useEffect, useState } from 'react';
import type { FinKamiSnapshot } from '@/lib/finKamiScheduled';

const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });

export function FinKamiScheduledPreview() {
  const [data, setData] = useState<{ preview: FinKamiSnapshot | null; expectedDate: string }>();
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/finkami/scheduled', { cache: 'no-store', signal: controller.signal }).then(res => {
      if (!res.ok) throw new Error();
      return res.json();
    }).then(setData).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, []);
  const preview = data?.preview;
  return <section className="space-y-2 rounded-xl border p-4">
    <h2 className="text-lg font-bold">Preview payout otomatis</h2>
    <p className="text-sm">Penarikan setiap pagi pukul 07.00 WIB untuk tanggal dilepas kemarin. Preview tidak masuk laporan penjualan atau laba rugi.</p>
    {error && <p role="alert">Preview tidak dapat dimuat.</p>}
    {!error && !data && <p>Memuat preview…</p>}
    {data && !preview && <p>Belum ada hasil penarikan terjadwal.</p>}
    {preview && <>
      <p>Tanggal dilepas: <strong>{preview.date}</strong> · Ditarik: {new Date(preview.pulledAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB</p>
      {preview.date !== data?.expectedDate && <p role="status">Belum ada hasil untuk {data?.expectedDate}. Ini hasil penarikan terakhir.</p>}
      {preview.error && <p role="alert">{preview.error}</p>}
      {preview.stores.some(s => s.status !== 'done' || s.skipped > 0) && <p role="status">Cakupan belum lengkap. Total hanya mencakup baris pesanan non-estimasi yang berhasil dibaca.</p>}
      <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead><tr>{['Toko', 'Marketplace', 'Pesanan', 'Omzet (Rp)', 'Fee (Rp)', 'Dana cair (Rp)', 'Status'].map(h => <th key={h} scope="col" className="p-2">{h}</th>)}</tr></thead>
        <tbody>{preview.stores.map(s => <tr key={s.id} className="border-t">
          <td className="p-2">{s.name}</td><td className="p-2">{s.marketplace}</td>
          {(s.status === 'done' ? [s.orders, s.amount, s.fees, s.income] : [null, null, null, null]).map((n, i) => <td key={i} className="p-2">{n === null ? '—' : number.format(n)}</td>)}
          <td className="p-2">{s.status === 'done' ? (s.skipped ? `${s.skipped} baris di luar preview` : 'Berhasil ditarik') : s.reason}</td>
        </tr>)}</tbody>
      </table></div>
    </>}
  </section>;
}
