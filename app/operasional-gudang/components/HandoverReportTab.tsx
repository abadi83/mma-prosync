'use client';

import { useMemo, useState } from 'react';
import type { AgregasiRow } from '@/app/context/AgregasiContext';
import { buildHandoverReport, handoverDay, normalizeResi, summarizeLargeHandovers } from '@/app/lib/handoverReport';

const inputClass = 'block rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal';

export function HandoverReportTab({ allRows }: { allRows: AgregasiRow[] }) {
  const [query, setQuery] = useState('');
  const [month, setMonth] = useState(() => handoverDay(new Date()).slice(0, 7));
  const byResi = useMemo(() => buildHandoverReport(allRows), [allRows]);
  const report = useMemo(() => summarizeLargeHandovers(byResi.values(), month), [byResi, month]);
  const resi = normalizeResi(query);
  const result = byResi.get(resi);
  const handover = result ? new Date(result.handoverAt || '') : null;

  return (
    <div className="mt-4 space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h3 className="font-bold text-slate-800">Telusuri Resi Handover</h3>
        <p className="mb-3 text-sm text-slate-500">Berdasarkan catatan gudang dan status marketplace yang tersimpan, bukan pelacakan kurir real-time.</p>
        <label className="text-sm font-semibold text-slate-700">Nomor resi
          <input className={`${inputClass} mt-1 w-full sm:max-w-md`} value={query} onChange={e => setQuery(e.target.value)} placeholder="Masukkan nomor resi lengkap" />
        </label>
        {result ? (
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            {[
              ['Status gudang', 'Handover tercatat'],
              ['Status marketplace', result.statusPesanan || 'Belum tersedia'],
              ['No. pesanan', result.noPesanan],
              ['Kurir', result.kurir],
              ['Marketplace / toko', [result.marketplace, result.namaToko].filter(Boolean).join(' / ')],
              ['ID handover', result.handoverId],
              ['Waktu handover (WIB)', handover && handoverDay(handover) ? handover.toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) : 'Belum tersedia'],
              ['Jenis paket', result.jenisPaket || 'Belum tercatat'],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-xs text-slate-500">{label}</dt><dd className="break-words font-semibold text-slate-800">{value || '—'}</dd>
              </div>
            ))}
          </dl>
        ) : resi && <p className="mt-3 text-sm text-slate-500">Tidak ada catatan handover untuk resi ini pada data yang tersedia.</p>}
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h3 className="font-bold text-slate-800">Rekap Paket Besar Keluar</h3>
        <p className="mb-3 text-sm text-slate-500">Satu resi dihitung sekali, berdasarkan tanggal handover terakhir (WIB). Rekap ini bukan jumlah paket selesai di marketplace.</p>
        <label className="text-sm font-semibold text-slate-700">Bulan handover
          <input className={`${inputClass} mt-1`} type="month" value={month} onChange={e => setMonth(e.target.value)} />
        </label>
        {month ? <>
          <p className="my-3 text-sm font-semibold text-slate-800">Total bulan ini: {report.total} paket</p>
          {report.days.length ? <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-600"><tr><th scope="col" className="px-3 py-2">Tanggal (WIB)</th><th scope="col" className="px-3 py-2 text-right">Paket keluar</th></tr></thead>
            <tbody>{report.days.map(([day, count]) => <tr key={day} className="border-t border-slate-100"><td className="px-3 py-2">{day}</td><td className="px-3 py-2 text-right">{count}</td></tr>)}</tbody>
          </table> : <p className="text-sm text-slate-500">Tidak ada Paket Besar tercatat pada bulan ini.</p>}
          <p className="mt-2 text-xs text-slate-500">Tanggal yang tidak tampil tidak memiliki handover Paket Besar tercatat.</p>
        </> : <p className="mt-3 text-sm text-slate-500">Pilih bulan untuk melihat rekap.</p>}
        {report.withoutDate > 0 && <p className="mt-2 text-xs text-amber-700">{report.withoutDate} Paket Besar tidak masuk rekap karena tanggal handover tidak tersedia atau tidak valid.</p>}
      </section>
    </div>
  );
}
