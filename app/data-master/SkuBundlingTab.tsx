'use client';

import { useCallback, useEffect, useState } from 'react';
import { rupiah } from '@/app/lib/skuTokoListing';
import { formatSelisih } from '@/app/lib/skuVarian';
import { SkuBundlingForm } from './SkuBundlingForm';

interface Toko {
  id: string; nama: string; marketplace: string;
  persenFee?: number; feeLain?: number; feeNominal?: number;
  targetMargin?: number; pajakPersen?: number; operasionalPersen?: number;
}

interface RingkasBundling {
  id: string; sku: string; nama: string; kategori: string; satuan: string;
  hargaJual: number; hargaLama: number; hppVarian: number; jumlahKomponen: number;
  perluTinjau: boolean; stok: number; aktif: number; parentSku: string; tipeStok: string;
}

/**
 * Tab 🎁 SKU Bundling — daftar + form buat SKU bundling baru.
 */
export function SkuBundlingTab({ tokoList }: { tokoList: Toko[] }) {
  const [daftar, setDaftar] = useState<RingkasBundling[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [mode, setMode] = useState<'daftar' | 'form'>('daftar');

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const res = await fetch('/api/sku-bundling');
      if (!res.ok) throw new Error('gagal');
      const d = await res.json();
      setDaftar(Array.isArray(d) ? d : []);
    } catch {
      setErr('Gagal memuat daftar SKU Bundling.'); setDaftar([]);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  if (mode === 'form') {
    return <SkuBundlingForm
      tokoList={tokoList}
      onSelesai={() => { setMode('daftar'); void load(); }}
      onBatal={() => setMode('daftar')} />;
  }

  return (
    <div>
      <div className="mb-1 h-1 w-16 rounded-full bg-gradient-to-r from-orange-500 to-orange-300" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-800 sm:text-xl">🎁 SKU Bundling</h2>
          <p className="text-sm text-slate-500">
            Buat SKU baru dari gabungan beberapa SKU komponen → hitung HPP → rekomendasi harga per toko.
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setMode('form')} className="rounded-xl bg-orange-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-orange-700">+ Buat SKU Bundling</button>
          <button onClick={() => void load()} className="rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-600 hover:bg-slate-200">⟳</button>
        </div>
      </div>

      {err && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{err}</p>}

      {loading ? (
        <p className="mt-4 text-center text-sm text-slate-400">⏳ Memuat…</p>
      ) : daftar.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
          Belum ada SKU Bundling. Klik <strong>+ Buat SKU Bundling</strong> untuk mulai.
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto rounded-xl border border-slate-100">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-orange-50 text-[11px] uppercase text-orange-600">
                <th className="px-3 py-2 font-semibold">SKU</th>
                <th className="px-3 py-2 font-semibold">Nama Produk</th>
                <th className="px-3 py-2 font-semibold">Komponen</th>
                <th className="px-3 py-2 font-semibold">HPP</th>
                <th className="px-3 py-2 font-semibold">Harga Jual</th>
                <th className="px-3 py-2 font-semibold">Stok</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50 bg-white">
              {daftar.map((d, i) => (
                <tr key={d.id} className={i % 2 === 0 ? 'bg-white' : 'bg-slate-50/30'}>
                  <td className="px-3 py-2 font-mono text-[11px] font-semibold text-orange-700">
                    {d.perluTinjau ? <span title="Harga komponen berubah sejak HPP dihitung.">⚠️ </span> : '🎁 '}{d.sku}
                  </td>
                  <td className="px-3 py-2 text-slate-700">{d.nama}</td>
                  <td className="px-3 py-2 text-slate-500">{d.jumlahKomponen} item</td>
                  <td className="px-3 py-2 font-semibold text-slate-800">{rupiah(d.hppVarian)}</td>
                  <td className="px-3 py-2 font-semibold text-orange-700">{rupiah(d.hargaJual)}</td>
                  <td className="px-3 py-2 text-slate-600">
                    {d.tipeStok === 'share'
                      ? <span title={`Stok mengikuti induk ${d.parentSku}`}>🔗 {d.parentSku}</span>
                      : d.stok}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
