'use client';
import React, { useEffect, useState } from 'react';
import { comparePricing, pricingEstimate, validPricing, type PriceBaseline, type Pricing } from '@/app/lib/skuPricing';
type Saved = PriceBaseline & { savedAt: string; by: string };
const fields = { fee: 'Potongan marketplace (%)', fixed: 'Biaya tetap (Rp)', target: 'Target keuntungan (%)', discount: 'Diskon rencana (%)' } as const;
const keys = Object.keys(fields) as (keyof Pricing)[];
const fmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });
export function SkuPricingNote({ id, cost, price, discounted, discountPercent }: { id: string; cost: number; price: number; discounted: number; discountPercent: number }) {
  const [saved, setSaved] = useState<Saved | null>();
  const [draft, setDraft] = useState({ fee: '', fixed: '', target: '', discount: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const url = `/api/sku-master/pricing?id=${encodeURIComponent(id)}`;
  const apply = (value: Saved | null) => {
    setSaved(value);
    if (value) setDraft({ fee: String(value.fee), fixed: String(value.fixed), target: String(value.target), discount: String(value.discount) });
  };
  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { signal: controller.signal }).then(async res => {
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      apply(body.settings);
    }).catch(e => { if (!controller.signal.aborted) setError(e.message || 'Setelan tidak dapat dimuat.'); });
    return () => controller.abort();
  }, [url]);
  const [mode, setMode] = useState<'profit' | 'markup' | 'margin'>('profit');
  const estimate = saved && pricingEstimate(saved, cost, price, discounted, discountPercent);
  const comparison = saved && comparePricing(saved, cost, price, discounted, discountPercent, mode);
  async function save() {
    const value = { fee: +draft.fee, fixed: +draft.fixed, target: +draft.target, discount: +draft.discount };
    if (keys.some(k => !draft[k].trim()) || !validPricing(value)) { setError('Isi semua angka yang valid. Isi 0 jika tidak berlaku.'); return; }
    setBusy(true); setError('');
    try {
      const res = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      apply(body.settings);
    } catch (e) { setError(e instanceof Error ? e.message : 'Gagal menyimpan setelan.'); }
    finally { setBusy(false); }
  }
  return <section className="col-span-2 space-y-2 rounded-xl border p-3 text-xs">
    <h3 className="font-semibold">Setelan harga dan estimasi keuntungan</h3>
    {saved === null && <p>Setelan harga belum tercatat.</p>}
    {saved === undefined && !error && <p>Memuat setelan…</p>}
    {saved && <p>Terakhir disimpan oleh {saved.by} · {new Date(saved.savedAt).toLocaleString('id-ID')} · Modal saat dicatat Rp{fmt.format(saved.cost)} · Target {fmt.format(saved.target)}% dari modal.</p>}
    {estimate && <p>Estimasi saat ini: <strong>Rp{fmt.format(estimate.profit)}/unit ({fmt.format(estimate.percent)}% dari modal)</strong>{estimate.profit < 0 ? ' · Rugi' : estimate.percent + 0.05 < saved!.target ? ' · Di bawah target' : ''}. Saran harga jual: Rp{fmt.format(estimate.suggested)}.</p>}
    {saved && <div className="space-y-2 rounded-lg bg-slate-50 p-2">
      <h4 className="font-semibold">Dampak perubahan modal</h4>
      <p>Modal patokan Rp{fmt.format(saved.cost)} → modal di formulir Rp{fmt.format(cost)}. Modal mengikuti data SKU dari Purchasing; harga jual tidak diubah otomatis.</p>
      <label>Pertahankan <select className="rounded border p-1" value={mode} onChange={e => setMode(e.target.value as typeof mode)}>
        <option value="profit">Laba rupiah</option><option value="markup">Keuntungan terhadap modal (%)</option><option value="margin">Margin penjualan (%)</option>
      </select></label>
      {comparison ? <p>Laba pada patokan: Rp{fmt.format(comparison.before.profit)}. Laba dengan harga sekarang: Rp{fmt.format(comparison.current.profit)}. Rekomendasi: <strong>Rp{fmt.format(comparison.suggested)}</strong>.</p>
        : <p>{saved.price === undefined ? 'Patokan harga lama belum tercatat. Simpan setelan untuk mulai mencatat harga database saat ini; riwayat lama tidak ditebak.' : 'Perbandingan tidak dapat dihitung dengan modal, harga, atau potongan ini.'}</p>}
      <p>Rekomendasi mempertahankan rasio diskon efektif formulir. Persentase terhadap modal berbeda dari margin terhadap penjualan.</p>
    </div>}
    {saved !== undefined && <details><summary className="cursor-pointer">{saved ? 'Lihat atau ubah setelan' : 'Catat setelan'}</summary>
      <div className="my-2 grid grid-cols-2 gap-2">{keys.map(k => <label key={k} className="flex flex-col">{fields[k]}<input type="number" min="0" step="any" className="rounded border p-1" value={draft[k]} onChange={e => setDraft({ ...draft, [k]: e.target.value })} /></label>)}</div>
      <button type="button" disabled={busy} onClick={save} className="rounded border px-2 py-1">{busy ? 'Menyimpan…' : 'Simpan setelan saja'}</button>
    </details>}
    {error && <p role="alert">{error}</p>}
    <p className="text-slate-500">Estimasi memakai harga dan modal di formulir. Menyimpan setelan tidak mengubah harga jual atau modal SKU.</p>
  </section>;
}
