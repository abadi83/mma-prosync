'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { rupiah } from '@/app/lib/skuTokoListing';

interface TokoTayang {
  tokoMpId: string;
  marketplace: string;
  tokoNama: string;
  tayang: boolean;
  hargaReal: number | null;
  hargaManual: number | null;
  diskonPersen: number;
  diskonNominal: number;
  hargaEfektif: number | null;
  laba: number | null;
  marginPersen: number | null;
  sumberHarga: string;
  terakhirSync: string;
}

const WARNA: Record<string, string> = {
  shopee: 'bg-orange-100 text-orange-700',
  lazada: 'bg-purple-100 text-purple-700',
  tiktok: 'bg-slate-800 text-white',
  tokopedia: 'bg-green-100 text-green-700',
  website: 'bg-violet-100 text-violet-700',
};

const warnaMp = (mp: string) => WARNA[String(mp || '').toLowerCase().split(' ')[0]] || 'bg-slate-100 text-slate-600';

const fmtTgl = (iso: string) => {
  if (!iso) return '-';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '-' : d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
};

/**
 * Ringkasan toko marketplace tempat SKU benar-benar tayang.
 * Sumber data: tabel sku_toko_listing (hasil upload MP + tayang manual).
 * Menggantikan input teks "Status Upload Toko" yang diisi manual.
 */
export function SkuTokoTayangRingkas({ skuId }: { skuId: string }) {
  const [items, setItems] = useState<TokoTayang[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    if (!skuId) return;
    setLoading(true); setErr('');
    try {
      const res = await fetch(`/api/sku-toko-listing?skuId=${encodeURIComponent(skuId)}`);
      if (!res.ok) throw new Error('gagal');
      const data = await res.json();
      const list: TokoTayang[] = (Array.isArray(data) ? data : []).map((l: any) => {
        const dasar = Number(l.hargaManual ?? l.hargaReal ?? 0);
        const potPersen = Math.round(dasar * (Number(l.diskonPersen) || 0) / 100);
        const efektif = dasar > 0 ? Math.max(0, dasar - potPersen - (Number(l.diskonNominal) || 0)) : null;
        return {
          tokoMpId: l.tokoMpId,
          marketplace: l.marketplace || '',
          tokoNama: l.tokoNama || '',
          tayang: l.tayang !== false,
          hargaReal: l.hargaReal,
          hargaManual: l.hargaManual ?? null,
          diskonPersen: Number(l.diskonPersen) || 0,
          diskonNominal: Number(l.diskonNominal) || 0,
          hargaEfektif: efektif,
          laba: l.laba,
          marginPersen: l.marginPersen,
          sumberHarga: l.sumberHarga || 'upload',
          terakhirSync: l.terakhirSync || '',
        };
      });
      setItems(list);
    } catch {
      setErr('Gagal memuat data toko.');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [skuId]);

  useEffect(() => { void load(); }, [load]);

  const tayang = items.filter(i => i.tayang);
  const tidakTayang = items.filter(i => !i.tayang);

  if (loading) return <p className="text-[11px] text-slate-400">⏳ Memuat data toko…</p>;
  if (err) return <p className="rounded-lg bg-red-50 px-2 py-1.5 text-[11px] text-red-600">{err}</p>;

  if (items.length === 0) {
    return (
      <div className="col-span-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2">
        <p className="text-[11px] text-slate-500">
          Belum tayang di toko marketplace mana pun.
          <span className="ml-1 text-slate-400">Upload produk MP atau pakai "Tayangkan ke Toko Lain".</span>
        </p>
      </div>
    );
  }

  return (
    <div className="col-span-2 rounded-xl border border-slate-200 bg-slate-50/60 p-2.5">
      <p className="text-xs font-bold text-slate-700">
        🏬 Tayang di {tayang.length} Toko Marketplace
        {tidakTayang.length > 0 && <span className="ml-1 font-normal text-slate-400">(+{tidakTayang.length} tidak tayang)</span>}
      </p>

      <div className="mt-1.5 space-y-1">
        {items.map(i => (
          <div key={i.tokoMpId}
            className={`flex flex-wrap items-center gap-1.5 rounded-lg border px-2 py-1 ${i.tayang ? 'border-emerald-200 bg-white' : 'border-slate-200 bg-slate-50 opacity-70'}`}>
            <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${warnaMp(i.marketplace)}`}>{i.marketplace}</span>
            <span className="text-[11px] font-semibold text-slate-700">{i.tokoNama}</span>
            <span className={`ml-1 text-[9px] font-bold ${i.tayang ? 'text-emerald-600' : 'text-slate-400'}`}>
              {i.tayang ? '✅' : '⏸'}
            </span>

            {i.hargaEfektif !== null && (
              <span className="ml-auto text-[10px] font-semibold text-slate-700">
                {rupiah(i.hargaEfektif)}
                {i.sumberHarga === 'manual' && <span className="ml-0.5 text-[8px] font-normal text-brand-600">(manual)</span>}
                {(i.diskonPersen > 0 || i.diskonNominal > 0) && (
                  <span className="ml-1 text-[8px] font-bold text-rose-600">
                    −{i.diskonPersen > 0 ? `${i.diskonPersen}%` : ''}
                    {i.diskonPersen > 0 && i.diskonNominal > 0 ? '+' : ''}
                    {i.diskonNominal > 0 ? rupiah(i.diskonNominal) : ''}
                  </span>
                )}
              </span>
            )}

            {i.laba !== null && (
              <span className={`text-[9px] font-semibold ${i.laba >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                laba {rupiah(i.laba)}
                {i.marginPersen !== null && ` • ${i.marginPersen.toFixed(1)}%`}
              </span>
            )}

            <span className="text-[8px] text-slate-400">{fmtTgl(i.terakhirSync)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
