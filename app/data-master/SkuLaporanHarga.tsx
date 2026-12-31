'use client';

import { useCallback, useEffect, useState } from 'react';
import { rupiah } from '@/app/lib/skuTokoListing';
import { mintaUbahSku } from './bukaUbahSku';

interface Baris {
  listingId: string;
  /** id SKU master (untuk membuka form Ubah SKU langsung). */
  skuId?: string;
  sku: string;
  nama: string;
  marketplace: string;
  tokoNama: string;
  tokoMpId: string;
  hargaTayang: number;
  hargaUsulan: number;
  selisih: number;
  bisaTurun: number;
  marginSekarang: number | null;
  marginTarget: number;
  labaSekarang: number | null;
  status: 'atas' | 'pas' | 'bawah';
}

interface Data {
  total: number;
  bisaTurun: number;
  diBawahTarget: number;
  items: Baris[];
}

const STATUS_META: Record<string, { label: string; cls: string }> = {
  atas: { label: '💡 Bisa Turun', cls: 'bg-violet-100 text-violet-700' },
  pas: { label: '✓ Sesuai', cls: 'bg-emerald-100 text-emerald-700' },
  bawah: { label: '⚠ Bawah Target', cls: 'bg-red-100 text-red-700' },
};

/**
 * Laporan SKU yang harga tayangnya di atas harga usulan (bisa diturunkan)
 * dan yang marginnya di bawah target.
 */
export function SkuLaporanHarga({ tokoList }: { tokoList: { id: string; nama: string; marketplace: string }[] }) {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [filterToko, setFilterToko] = useState('');
  const [filterStatus, setFilterStatus] = useState<'semua' | 'atas' | 'bawah'>('atas');
  const [cari, setCari] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const url = filterToko
        ? `/api/sku-toko-listing/laporan-harga?tokoMpId=${encodeURIComponent(filterToko)}`
        : '/api/sku-toko-listing/laporan-harga';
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

  if (loading) return <p className="text-[11px] text-slate-400">⏳ Membuat laporan…</p>;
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
          <h3 className="text-sm font-bold text-slate-800">📊 Laporan Harga vs Target Margin</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            SKU yang harganya bisa diturunkan agar kompetitif tanpa turun di bawah target margin.
          </p>
        </div>
        <button type="button" onClick={() => void load()} className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-200">⟳</button>
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
        <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
          💡 Bisa Turun: {data.bisaTurun}
        </span>
        <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-700">
          ⚠ Bawah Target: {data.diBawahTarget}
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
          <option value="atas">💡 Bisa Turun</option>
          <option value="bawah">⚠ Bawah Target</option>
          <option value="semua">Semua</option>
        </select>
      </div>

      <div className="mt-2 max-h-96 overflow-auto rounded-xl border border-slate-100">
        <table className="w-full text-left text-[11px]">
          <thead className="sticky top-0 bg-slate-100 text-[10px] uppercase text-slate-600">
            <tr>
              <th className="px-2 py-1.5 font-semibold">SKU</th>
              <th className="px-2 py-1.5 font-semibold">Toko</th>
              <th className="px-2 py-1.5 font-semibold text-right">Harga Tayang</th>
              <th className="px-2 py-1.5 font-semibold text-right">Usulan</th>
              <th className="px-2 py-1.5 font-semibold text-right">Bisa Turun</th>
              <th className="px-2 py-1.5 font-semibold text-right">Margin</th>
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
                <tr key={i.listingId}>
                  <td className="px-2 py-1">
                    <span className="font-mono text-[10px] font-semibold text-slate-800">{i.sku}</span>
                    {i.nama && <span className="ml-1 text-[9px] text-slate-400">{i.nama.slice(0, 22)}</span>}
                  </td>
                  <td className="px-2 py-1 text-[10px] text-slate-600">{i.marketplace} — {i.tokoNama}</td>
                  <td className="px-2 py-1 text-right font-semibold text-slate-700">{rupiah(i.hargaTayang)}</td>
                  <td className="px-2 py-1 text-right text-violet-700">{rupiah(i.hargaUsulan)}</td>
                  <td className={`px-2 py-1 text-right font-bold ${i.bisaTurun > 0 ? 'text-violet-700' : 'text-slate-300'}`}>
                    {i.bisaTurun > 0 ? `−${rupiah(i.bisaTurun)}` : '-'}
                  </td>
                  <td className={`px-2 py-1 text-right font-semibold ${i.marginSekarang !== null && i.marginSekarang >= i.marginTarget ? 'text-emerald-600' : 'text-red-600'}`}>
                    {i.marginSekarang !== null ? `${i.marginSekarang.toFixed(1)}%` : '-'}
                    <span className="ml-0.5 text-[9px] font-normal text-slate-400">/{i.marginTarget}%</span>
                  </td>
                  <td className="px-2 py-1">
                    <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${meta.cls}`}>{meta.label}</span>
                  </td>
                  <td className="px-2 py-1">
                    {/* Shortcut: langsung buka form Ubah SKU di tab Harga — tanpa pindah tab & cari manual. */}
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
        💡 <strong>Bisa Turun</strong> = harga tayang di atas harga usulan; menurunkan sampai harga usulan masih
        memenuhi target margin. <strong>Bawah Target</strong> = harga tayang terlalu rendah; laba kurang dari target.
      </p>
    </div>
  );
}
