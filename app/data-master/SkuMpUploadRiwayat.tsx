'use client';

import { useCallback, useEffect, useState } from 'react';

interface Riwayat {
  id: string;
  marketplace: string;
  tokoNama: string;
  namaFile: string;
  totalBaris: number;
  cocok: number;
  tersimpan: number;
  tidakCocok: number;
  dilewati: number;
  gagal: number;
  rugi: number;
  tanpaHpp: number;
  feePersen: number;
  targetMargin: number;
  oleh: string;
  createdAt: string;
}

interface StatusToko {
  tokoMpId: string;
  marketplace: string;
  tokoNama: string;
  jumlahUpload: number;
  uploadTerakhir: string;
  listingAktif: number;
  totalTersimpan: number;
}

const fmtWaktu = (iso: string) => {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '-';
  return d.toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

/**
 * Riwayat upload produk marketplace: per toko dan per kejadian upload.
 */
export function SkuMpUploadRiwayat() {
  const [tab, setTab] = useState<'toko' | 'log'>('toko');
  const [perToko, setPerToko] = useState<StatusToko[]>([]);
  const [log, setLog] = useState<Riwayat[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const [r1, r2] = await Promise.all([
        fetch('/api/sku-mp-upload-log?status=1'),
        fetch('/api/sku-mp-upload-log?limit=200'),
      ]);
      if (r1.ok) {
        const d = await r1.json();
        setPerToko(Array.isArray(d) ? d : []);
      }
      if (r2.ok) {
        const d = await r2.json();
        setLog(Array.isArray(d) ? d : []);
      }
    } catch {
      setErr('Gagal memuat riwayat upload.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const belumUpload = perToko.filter(t => t.jumlahUpload === 0);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-800">📤 Riwayat Upload Produk MP</h3>
          <p className="mt-0.5 text-xs text-slate-500">Toko mana saja yang sudah di-upload, kapan, dan hasilnya.</p>
        </div>
        <button type="button" onClick={() => void load()} className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-200">⟳ Muat ulang</button>
      </div>

      <nav className="mt-3 flex gap-1 rounded-xl bg-slate-100 p-1">
        {([['toko', '🏬 Status per Toko'], ['log', '📋 Riwayat Upload']] as const).map(([k, label]) => (
          <button key={k} type="button" onClick={() => setTab(k)}
            className={`flex-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition ${tab === k ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-500'}`}>
            {label}
          </button>
        ))}
      </nav>

      {err && <p className="mt-2 rounded-lg bg-red-50 px-2 py-1.5 text-[11px] text-red-600">{err}</p>}
      {loading && <p className="mt-2 text-[11px] text-slate-400">⏳ Memuat…</p>}

      {tab === 'toko' && !loading && (
        <>
          {belumUpload.length > 0 && (
            <p className="mt-2 rounded-lg bg-amber-50 px-2 py-1.5 text-[11px] font-semibold text-amber-700">
              ⚠️ {belumUpload.length} toko belum pernah di-upload: {belumUpload.map(t => `${t.marketplace} — ${t.tokoNama}`).join(', ')}
            </p>
          )}
          <div className="mt-2 overflow-x-auto rounded-xl border border-slate-100">
            <table className="w-full text-left text-[11px]">
              <thead>
                <tr className="bg-brand-50 text-[10px] uppercase text-brand-500">
                  <th className="px-2 py-2 font-semibold">Marketplace</th>
                  <th className="px-2 py-2 font-semibold">Toko</th>
                  <th className="px-2 py-2 font-semibold">Upload</th>
                  <th className="px-2 py-2 font-semibold">Terakhir</th>
                  <th className="px-2 py-2 font-semibold">Listing aktif</th>
                  <th className="px-2 py-2 font-semibold">Total tersimpan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {perToko.length === 0 ? (
                  <tr><td colSpan={6} className="px-2 py-6 text-center text-slate-400">Belum ada toko marketplace.</td></tr>
                ) : perToko.map(t => (
                  <tr key={t.tokoMpId} className={t.jumlahUpload === 0 ? 'bg-amber-50/40' : ''}>
                    <td className="px-2 py-1.5 font-semibold text-slate-700">{t.marketplace}</td>
                    <td className="px-2 py-1.5 text-slate-600">{t.tokoNama}</td>
                    <td className="px-2 py-1.5">
                      {t.jumlahUpload > 0
                        ? <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">{t.jumlahUpload}×</span>
                        : <span className="rounded-full bg-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">belum</span>}
                    </td>
                    <td className="px-2 py-1.5 text-[10px] text-slate-500">{fmtWaktu(t.uploadTerakhir)}</td>
                    <td className="px-2 py-1.5 font-semibold text-violet-700">{t.listingAktif}</td>
                    <td className="px-2 py-1.5 text-slate-500">{t.totalTersimpan}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'log' && !loading && (
        <div className="mt-2 overflow-x-auto rounded-xl border border-slate-100">
          <table className="w-full text-left text-[11px]">
            <thead>
              <tr className="bg-brand-50 text-[10px] uppercase text-brand-500">
                <th className="px-2 py-2 font-semibold">Waktu</th>
                <th className="px-2 py-2 font-semibold">Toko</th>
                <th className="px-2 py-2 font-semibold">File</th>
                <th className="px-2 py-2 font-semibold">Baris</th>
                <th className="px-2 py-2 font-semibold">Cocok</th>
                <th className="px-2 py-2 font-semibold">Tersimpan</th>
                <th className="px-2 py-2 font-semibold">Tdk cocok</th>
                <th className="px-2 py-2 font-semibold">Rugi</th>
                <th className="px-2 py-2 font-semibold">Oleh</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {log.length === 0 ? (
                <tr><td colSpan={9} className="px-2 py-6 text-center text-slate-400">Belum ada riwayat upload.</td></tr>
              ) : log.map(r => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap px-2 py-1.5 text-[10px] text-slate-500">{fmtWaktu(r.createdAt)}</td>
                  <td className="px-2 py-1.5 text-slate-700">{r.marketplace} — {r.tokoNama}</td>
                  <td className="max-w-[150px] truncate px-2 py-1.5 text-[10px] text-slate-500" title={r.namaFile}>{r.namaFile || '-'}</td>
                  <td className="px-2 py-1.5">{r.totalBaris}</td>
                  <td className="px-2 py-1.5 text-emerald-700">{r.cocok}</td>
                  <td className="px-2 py-1.5 font-semibold text-emerald-700">{r.tersimpan}</td>
                  <td className="px-2 py-1.5 text-amber-600">{r.tidakCocok}</td>
                  <td className={`px-2 py-1.5 ${r.rugi > 0 ? 'font-bold text-red-600' : 'text-slate-400'}`}>{r.rugi}</td>
                  <td className="px-2 py-1.5 text-[10px] text-slate-400">{r.oleh || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
