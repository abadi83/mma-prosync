'use client';

import { useCallback, useEffect, useState } from 'react';
import { rupiah } from '@/app/lib/skuTokoListing';
import { mintaUbahSku } from './bukaUbahSku';

interface Baris {
  skuId: string;
  sku: string;
  nama: string;
  marketplace: string;
  tokoNama: string;
  tokoMpId: string;
  hpp: number;
  hargaJual: number;
  hargaMp: number;
  hargaUsulan: number;
  selisih: number;
  selisihPersen: number;
  status: 'sinkron' | 'atas' | 'bawah';
  selisihJualVsMp: number;
}

interface Data {
  total: number;
  sinkron: number;
  atas: number;
  bawah: number;
  items: Baris[];
}

const STATUS_META: Record<string, { label: string; cls: string }> = {
  atas: { label: '📈 Jual > Usulan', cls: 'bg-violet-100 text-violet-700' },
  sinkron: { label: '✓ Sinkron', cls: 'bg-emerald-100 text-emerald-700' },
  bawah: { label: '📉 Jual < Usulan', cls: 'bg-red-100 text-red-700' },
};

/**
 * Laporan: Harga Jual (Master SKU) vs Harga Usulan MP per toko.
 * Menandai SKU yang harga internalnya tidak sinkron dengan kebutuhan marketplace.
 */
export function SkuLaporanSinkron({ tokoList }: { tokoList: { id: string; nama: string; marketplace: string }[] }) {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [filterToko, setFilterToko] = useState('');
  const [filterStatus, setFilterStatus] = useState<'atas' | 'bawah' | 'sinkron' | 'semua'>('bawah');
  const [cari, setCari] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const url = filterToko
        ? `/api/sku-toko-listing/laporan-sinkron?tokoMpId=${encodeURIComponent(filterToko)}`
        : '/api/sku-toko-listing/laporan-sinkron';
      const res = await fetch(url);
      const d = await res.json();
      if (!res.ok) { setErr(d?.error || 'Gagal memuat laporan.'); return; }
      setData(d);
    } catch {
      setErr('Gagal memuat laporan.');
    } finally {
      setLoading(false);
    }
  }, [filterToko]);

  useEffect(() => { void load(); }, [load]);

  if (loading) return <p className="text-[11px] text-slate-400">⏳ Membandingkan harga…</p>;
  if (err) return <p className="rounded-lg bg-red-50 px-2 py-1.5 text-[11px] text-red-600">{err}</p>;
  if (!data) return null;

  const q = cari.toLowerCase().trim();
  const tampil = data.items.filter(i => {
    if (filterStatus !== 'semua' && i.status !== filterStatus) return false;
    if (q && !i.sku.toLowerCase().includes(q) && !i.nama.toLowerCase().includes(q)) return false;
    return true;
  }).slice(0, 100);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-800">🔀 Laporan Sinkron Harga Jual vs Usulan MP</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Harga Jual di Master SKU (internal) dibandingkan harga usulan marketplace per toko.
          </p>
        </div>
        <button type="button" onClick={() => void load()} className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-200">⟳</button>
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
        <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-700">
          📉 Jual &lt; Usulan: {data.bawah}
        </span>
        <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
          📈 Jual &gt; Usulan: {data.atas}
        </span>
        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
          ✓ Sinkron: {data.sinkron}
        </span>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
          Total: {data.total}
        </span>
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
        <input value={cari} onChange={e => setCari(e.target.value)} placeholder="🔍 Cari SKU / nama…"
          className="min-w-[140px] flex-1 rounded-lg border px-2 py-1 text-[11px]" />
        <select value={filterToko} onChange={e => setFilterToko(e.target.value)} className="rounded-lg border px-2 py-1 text-[11px]">
          <option value="">Semua Toko</option>
          {tokoList.map(t => <option key={t.id} value={t.id}>{t.marketplace} — {t.nama}</option>)}
        </select>
        <select value={filterStatus} onChange={e => setFilterStatus(e.target.value as any)} className="rounded-lg border px-2 py-1 text-[11px]">
          <option value="bawah">📉 Jual &lt; Usulan (perlu naik)</option>
          <option value="atas">📈 Jual &gt; Usulan (bisa turun)</option>
          <option value="sinkron">✓ Sinkron</option>
          <option value="semua">Semua</option>
        </select>
      </div>

      <div className="mt-2 max-h-96 overflow-auto rounded-xl border border-slate-100">
        <table className="w-full text-left text-[11px]">
          <thead className="sticky top-0 bg-slate-100 text-[10px] uppercase text-slate-600">
            <tr>
              <th className="px-2 py-1.5 font-semibold">SKU</th>
              <th className="px-2 py-1.5 font-semibold">Toko</th>
              <th className="px-2 py-1.5 font-semibold text-right">HPP</th>
              <th className="px-2 py-1.5 font-semibold text-right">Harga Jual</th>
              <th className="px-2 py-1.5 font-semibold text-right">Usulan MP</th>
              <th className="px-2 py-1.5 font-semibold text-right">Selisih</th>
              <th className="px-2 py-1.5 font-semibold">Status</th>
              <th className="px-2 py-1.5 font-semibold"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {tampil.length === 0 ? (
              <tr><td colSpan={8} className="px-2 py-6 text-center text-slate-400">Tidak ada data sesuai filter.</td></tr>
            ) : tampil.map(i => {
              const meta = STATUS_META[i.status];
              return (
                <tr key={`${i.skuId}-${i.tokoMpId}`}>
                  <td className="px-2 py-1">
                    <span className="font-mono text-[10px] font-semibold text-slate-800">{i.sku}</span>
                    {i.nama && <span className="ml-1 text-[9px] text-slate-400">{i.nama.slice(0, 20)}</span>}
                  </td>
                  <td className="px-2 py-1 text-[10px] text-slate-600">{i.marketplace} — {i.tokoNama}</td>
                  <td className="px-2 py-1 text-right text-slate-500">{rupiah(i.hpp)}</td>
                  <td className="px-2 py-1 text-right font-semibold text-slate-800">{rupiah(i.hargaJual)}</td>
                  <td className="px-2 py-1 text-right font-semibold text-violet-700">{rupiah(i.hargaUsulan)}</td>
                  <td className={`px-2 py-1 text-right font-bold ${i.selisih >= 0 ? 'text-violet-700' : 'text-red-600'}`}>
                    {i.selisih >= 0 ? '+' : ''}{rupiah(i.selisih)}
                    <span className="ml-0.5 text-[9px] font-normal text-slate-400">
                      ({i.selisihPersen >= 0 ? '+' : ''}{i.selisihPersen.toFixed(1)}%)
                    </span>
                  </td>
                  <td className="px-2 py-1">
                    <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${meta.cls}`}>{meta.label}</span>
                  </td>
                  <td className="px-2 py-1">
                    {/* Shortcut: buka form Ubah SKU di tab Harga untuk menyesuaikan harga jual produk ini. */}
                    <button type="button" onClick={() => mintaUbahSku({ id: i.skuId, sku: i.sku, tabForm: 'harga' })}
                      title="Buka form Ubah SKU (tab Harga) untuk produk ini"
                      className="whitespace-nowrap rounded bg-brand-100 px-1.5 py-0.5 text-[10px] font-semibold text-brand-700 hover:bg-brand-200">✏️ Edit Produk</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="mt-1.5 text-[10px] leading-relaxed text-slate-400">
        📉 <strong>Jual &lt; Usulan</strong> = harga jual internal lebih rendah dari kebutuhan MP →
        bisa kurang margin kalau dipakai. 📈 <strong>Jual &gt; Usulan</strong> = bisa diturunkan agar kompetitif.
        Toleransi ±2% dianggap sinkron.
      </p>
    </div>
  );
}
