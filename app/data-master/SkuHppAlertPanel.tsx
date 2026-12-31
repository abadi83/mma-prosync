'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { rupiah } from '@/app/lib/skuTokoListing';

interface Alert {
  id: string;
  sku: string;
  nama: string;
  hppLama: number;
  hppBaru: number;
  selisih: number;
  persen: number;
  arah: 'naik' | 'turun';
  hargaJualSaat: number;
  sumber: string;
  createdAt: string;
}

const fmtTanggal = (iso: string) => {
  if (!iso) return '-';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '-' : d.toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

/**
 * Panel notifikasi perubahan HPP (modal) Master SKU.
 * HPP berubah → laba bersih ikut berubah → harga jual perlu ditinjau.
 */
export function SkuHppAlertPanel() {
  const [items, setItems] = useState<Alert[]>([]);
  const [loading, setLoading] = useState(true);   // mulai true agar tidak return null saat render pertama
  const [err, setErr] = useState('');
  const [dimuat, setDimuat] = useState(false);    // sudah pernah selesai memuat?
  const [buka, setBuka] = useState(false);
  const [pilih, setPilih] = useState<Set<string>>(new Set());
  const [proses, setProses] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const res = await fetch('/api/sku-hpp-alert');
      if (!res.ok) throw new Error('gagal');
      const data = await res.json();
      setItems(Array.isArray(data) ? data : []);
    } catch {
      setErr('Gagal memuat notifikasi perubahan HPP.');
      setItems([]);
    } finally {
      setLoading(false);
      setDimuat(true);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const tandaiSelesai = async (ids: string[]) => {
    if (ids.length === 0) return;
    setProses(true);
    try {
      const res = await fetch('/api/sku-hpp-alert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      });
      if (res.ok) {
        setItems(prev => prev.filter(i => !ids.includes(i.id)));
        setPilih(new Set());
      }
    } catch { /* diamkan */ }
    setProses(false);
  };

  const togglePilih = (id: string) => {
    setPilih(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const naik = items.filter(i => i.arah === 'naik').length;
  const turun = items.filter(i => i.arah === 'turun').length;

  // Sembunyikan hanya setelah pemuatan selesai dan memang tidak ada data & error.
  if (dimuat && items.length === 0 && !err) return null;

  return (
    <div className="mb-4 rounded-2xl border border-sky-300 bg-sky-50/60 p-3">
      <button type="button" onClick={() => setBuka(!buka)} className="flex w-full items-center justify-between text-left">
        <span className="text-xs font-bold text-sky-800">
          🔔 {items.length} SKU modal (HPP) berubah — harga jual perlu ditinjau
        </span>
        <span className="text-[11px] text-sky-600">{buka ? '▲ Tutup' : '▼ Lihat'}</span>
      </button>

      <div className="mt-1 flex flex-wrap gap-1">
        {naik > 0 && <span className="rounded-full bg-red-200/70 px-2 py-0.5 text-[10px] font-semibold text-red-800">📈 HPP naik: {naik}</span>}
        {turun > 0 && <span className="rounded-full bg-emerald-200/70 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">📉 HPP turun: {turun}</span>}
      </div>

      <p className="mt-0.5 text-[10px] text-sky-700">
        HPP berubah membuat laba bersih ikut berubah. Periksa harga jual / harga tayang MP, lalu tandai selesai.
      </p>

      {err && <p className="mt-2 rounded-lg bg-red-50 px-2 py-1.5 text-[11px] text-red-600">{err}</p>}

      {buka && (
        <div className="mt-2">
          {pilih.size > 0 && (
            <div className="mb-1.5 flex flex-wrap items-center gap-2 rounded-lg bg-white px-2 py-1.5">
              <span className="text-[11px] font-semibold text-sky-700">{pilih.size} dipilih</span>
              <button type="button" onClick={() => void tandaiSelesai([...pilih])} disabled={proses}
                className="rounded-lg bg-sky-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-sky-700 disabled:opacity-50">
                {proses ? '⏳...' : '✓ Tandai sudah ditinjau'}
              </button>
              <button type="button" onClick={() => setPilih(new Set())} className="text-[10px] text-slate-500">Batal</button>
            </div>
          )}

          {loading ? (
            <p className="text-[11px] text-sky-700">⏳ Memuat…</p>
          ) : (
            <div className="max-h-72 overflow-y-auto rounded-lg border border-sky-200 bg-white">
              <table className="w-full text-left text-[11px]">
                <thead className="sticky top-0 bg-sky-100 text-[10px] uppercase text-sky-800">
                  <tr>
                    <th className="px-2 py-1.5"></th>
                    <th className="px-2 py-1.5 font-semibold">SKU</th>
                    <th className="px-2 py-1.5 font-semibold">HPP Lama → Baru</th>
                    <th className="px-2 py-1.5 font-semibold">Selisih</th>
                    <th className="px-2 py-1.5 font-semibold">Harga Jual</th>
                    <th className="px-2 py-1.5 font-semibold">Kapan</th>
                    <th className="px-2 py-1.5"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sky-50">
                  {items.map(i => (
                    <tr key={i.id} className={pilih.has(i.id) ? 'bg-sky-50/60' : ''}>
                      <td className="px-2 py-1">
                        <input type="checkbox" aria-label={`Pilih ${i.sku}`} checked={pilih.has(i.id)} onChange={() => togglePilih(i.id)} className="rounded" />
                      </td>
                      <td className="px-2 py-1">
                        <span className="font-mono text-[10px] font-semibold text-slate-800">{i.sku}</span>
                        {i.nama && <span className="ml-1 text-[9px] text-slate-400">{i.nama}</span>}
                      </td>
                      <td className="px-2 py-1 text-[10px]">
                        <span className="text-slate-500">{rupiah(i.hppLama)}</span>
                        <span className="mx-1 text-slate-400">→</span>
                        <span className="font-semibold text-slate-800">{rupiah(i.hppBaru)}</span>
                      </td>
                      <td className={`px-2 py-1 text-[10px] font-bold ${i.arah === 'naik' ? 'text-red-600' : 'text-emerald-600'}`}>
                        {i.arah === 'naik' ? '📈 +' : '📉 '}{rupiah(i.selisih)}
                        <span className="ml-1 font-normal text-slate-400">({i.persen.toFixed(1)}%)</span>
                      </td>
                      <td className="px-2 py-1 text-[10px] text-slate-600">{rupiah(i.hargaJualSaat)}</td>
                      <td className="px-2 py-1 text-[9px] text-slate-400">{fmtTanggal(i.createdAt)}</td>
                      <td className="px-2 py-1">
                        <button type="button" onClick={() => void tandaiSelesai([i.id])} disabled={proses}
                          className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 hover:bg-sky-200 disabled:opacity-50">✓</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
