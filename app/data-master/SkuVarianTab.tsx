'use client';

import { useCallback, useEffect, useState } from 'react';
import { rupiah } from '@/app/lib/skuTokoListing';
import { formatSelisih } from '@/app/lib/skuVarian';
import { SkuVarianForm } from './SkuVarianForm';

interface Toko {
  id: string; nama: string; marketplace: string;
  persenFee?: number; feeLain?: number; feeNominal?: number;
  targetMargin?: number; pajakPersen?: number; operasionalPersen?: number;
}

interface RingkasVarian {
  id: string; sku: string; nama: string; kategori: string; satuan: string;
  hargaJual: number; hargaLama: number; hppVarian: number; jumlahKomponen: number;
  perluTinjau: boolean; stok: number; aktif: number; parentSku: string; tipeStok: string;
}

interface SkuShare {
  id: string; sku: string; nama: string; kategori: string;
  tipeStok: string; parentSku: string; skuVarian: boolean; hargaJual: number; hargaBaru: number;
}

/**
 * Tab 🔗 SKU Varian — daftar SKU varian + pilih SKU existing untuk rekalkulasi
 * HPP presisi & perbandingan harga jual lama vs baru per toko marketplace.
 */
export function SkuVarianTab({ tokoList }: { tokoList: Toko[] }) {
  const [daftar, setDaftar] = useState<RingkasVarian[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [mode, setMode] = useState<'daftar' | 'form'>('daftar');
  const [editId, setEditId] = useState<string | null>(null);
  const [pilihExisting, setPilihExisting] = useState(false);
  const [skuShare, setSkuShare] = useState<SkuShare[]>([]);
  const [loadingShare, setLoadingShare] = useState(false);
  const [cari, setCari] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const res = await fetch('/api/sku-varian');
      if (!res.ok) throw new Error('gagal');
      const d = await res.json();
      setDaftar(Array.isArray(d) ? d : []);
    } catch {
      setErr('Gagal memuat daftar SKU Varian.'); setDaftar([]);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const bukaExisting = async () => {
    setPilihExisting(true); setLoadingShare(true); setErr('');
    try {
      const res = await fetch('/api/sku-varian?existing=1');
      if (!res.ok) throw new Error('gagal');
      const data = await res.json();
      setSkuShare(Array.isArray(data) ? data : []);
    } catch {
      setSkuShare([]); setErr('Gagal memuat daftar SKU existing.');
    } finally { setLoadingShare(false); }
  };

  if (mode === 'form') {
    return <SkuVarianForm
      tokoList={tokoList}
      editId={editId}
      onSelesai={() => { setMode('daftar'); setEditId(null); void load(); }}
      onBatal={() => { setMode('daftar'); setEditId(null); }} />;
  }

  const tersaring = cari.trim()
    ? skuShare.filter(s => `${s.sku} ${s.nama}`.toLowerCase().includes(cari.toLowerCase()))
    : skuShare;

  return (
    <div>
      <div className="mb-1 h-1 w-16 rounded-full bg-gradient-to-r from-teal-500 to-teal-300" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-800 sm:text-xl">🔗 SKU Varian</h2>
          <p className="text-sm text-slate-500">
            Gabungan beberapa SKU komponen → hitung ulang HPP presisi → bandingkan harga jual lama vs baru per toko.
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => void bukaExisting()} className="rounded-xl bg-teal-100 px-3 py-1.5 text-sm font-semibold text-teal-700 hover:bg-teal-200">Pilih SKU Existing</button>
          <button onClick={() => void load()} className="rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-600 hover:bg-slate-200">⟳</button>
        </div>
      </div>

      {err && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{err}</p>}

      {pilihExisting && (
        <div className="mt-3 rounded-xl border border-teal-200 bg-teal-50 p-3">
          <p className="mb-2 text-sm font-semibold text-teal-800">Pilih SKU existing (share / memuat '+') untuk dijadikan SKU Varian</p>
          <input value={cari} onChange={e => setCari(e.target.value)} placeholder="🔍 Cari kode / nama SKU…"
            className="mb-2 w-full rounded-xl border border-teal-200 px-3 py-1.5 text-sm focus:border-teal-500 focus:outline-none" />
          {loadingShare ? <p className="text-sm text-slate-500">Memuat SKU…</p>
            : tersaring.length === 0 ? <p className="text-sm text-slate-500">Tidak ada SKU share/&apos;+&apos; yang cocok.</p>
            : (
              <div className="max-h-72 overflow-y-auto rounded-lg border border-teal-200 bg-white">
                {tersaring.map(s => (
                  <button key={s.id} type="button"
                    onClick={() => { setEditId(s.id); setPilihExisting(false); setMode('form'); }}
                    className="flex w-full items-center gap-2 border-b border-slate-100 px-3 py-1.5 text-left text-xs last:border-0 hover:bg-teal-50">
                    <span className="font-mono font-semibold text-teal-700">{s.sku}</span>
                    <span className="min-w-0 flex-1 truncate text-slate-600" title={s.nama}>{s.nama}</span>
                    {s.tipeStok === 'share' && <span className="rounded-full bg-teal-100 px-1.5 py-0.5 text-[9px] font-bold text-teal-700">share</span>}
                    {s.skuVarian && <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700">varian</span>}
                  </button>
                ))}
              </div>
            )}
          <button type="button" onClick={() => setPilihExisting(false)} className="mt-2 text-xs font-semibold text-slate-600">Batal</button>
        </div>
      )}

      {loading ? (
        <p className="mt-4 text-center text-sm text-slate-400">⏳ Memuat…</p>
      ) : daftar.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
          Belum ada SKU Varian. Klik <strong>Pilih SKU Existing</strong> untuk mulai mengedit SKU share menjadi SKU Varian.
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto rounded-xl border border-slate-100">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-teal-50 text-[11px] uppercase text-teal-600">
                <th className="px-3 py-2 font-semibold">SKU</th>
                <th className="px-3 py-2 font-semibold">Nama Produk</th>
                <th className="px-3 py-2 font-semibold">Komponen</th>
                <th className="px-3 py-2 font-semibold">HPP Varian</th>
                <th className="px-3 py-2 font-semibold">Harga Lama → Jual</th>
                <th className="px-3 py-2 font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50 bg-white">
              {daftar.map((d, i) => {
                const selisih = d.hargaLama > 0 && d.hargaJual > 0 ? d.hargaJual - d.hargaLama : null;
                const persen = selisih !== null && d.hargaLama > 0 ? (selisih / d.hargaLama) * 100 : null;
                return (
                  <tr key={d.id} className={i % 2 === 0 ? 'bg-white' : 'bg-slate-50/30'}>
                    <td className="px-3 py-2 font-mono text-[11px] font-semibold text-teal-700">
                      {d.perluTinjau ? <span title="Harga komponen berubah sejak HPP dihitung.">⚠️ </span> : '🔗 '}{d.sku}
                    </td>
                    <td className="px-3 py-2 text-slate-700">{d.nama}</td>
                    <td className="px-3 py-2 text-slate-500">{d.jumlahKomponen} item</td>
                    <td className="px-3 py-2 font-semibold text-slate-800">{rupiah(d.hppVarian)}</td>
                    <td className="px-3 py-2 text-slate-700">
                      {d.hargaLama > 0 ? rupiah(d.hargaLama) : '-'} → <span className="font-semibold text-teal-700">{d.hargaJual > 0 ? rupiah(d.hargaJual) : '-'}</span>
                      {selisih !== null && <span className={`ml-1 text-[10px] ${selisih > 0 ? 'text-emerald-600' : selisih < 0 ? 'text-rose-600' : 'text-slate-400'}`}>{formatSelisih(selisih, persen).text}</span>}
                    </td>
                    <td className="px-3 py-2">
                      <button onClick={() => { setEditId(d.id); setMode('form'); }}
                        className="rounded-lg bg-teal-100 px-2 py-1 text-[11px] font-semibold text-teal-700 hover:bg-teal-200">✏️ Edit</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

