'use client';

import { useCallback, useEffect, useState } from 'react';
import { rupiah } from '@/app/lib/skuTokoListing';

interface TokoRek {
  tokoMpId: string;
  marketplace: string;
  tokoNama: string;
  feePersen: number;
  feeNominal: number;
  pajakPersen: number;
  operasionalPersen: number;
  targetMargin: number;
  hargaUsulan: number | null;
  labaUsulan: number | null;
  sudahAda: boolean;
  tayangSekarang: boolean;
  hargaSekarang: number | null;
}

interface Data {
  sku: { id: string; sku: string; nama: string; hpp: number; hargaJual: number };
  toko: TokoRek[];
}

/**
 * Tayangkan SKU ke toko marketplace lain dengan harga rekomendasi
 * dari setelan tiap toko (fee, pajak, operasional, target margin).
 */
export function SkuTayangKeTokoLain({ skuId, onSelesai }: { skuId: string; onSelesai?: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [buka, setBuka] = useState(false);
  const [pilih, setPilih] = useState<Set<string>>(new Set());
  const [harga, setHarga] = useState<Record<string, string>>({});
  const [proses, setProses] = useState(false);
  const [hasil, setHasil] = useState('');

  const load = useCallback(async () => {
    if (!skuId) return;
    setLoading(true); setErr('');
    try {
      const res = await fetch(`/api/sku-toko-listing/rekomendasi?skuId=${encodeURIComponent(skuId)}`);
      const d = await res.json();
      if (!res.ok) { setErr(d?.error || 'Gagal memuat rekomendasi.'); return; }
      setData(d);
      const h: Record<string, string> = {};
      (d.toko || []).forEach((t: TokoRek) => {
        if (!t.sudahAda && t.hargaUsulan) h[t.tokoMpId] = String(t.hargaUsulan);
      });
      setHarga(h);
    } catch {
      setErr('Gagal memuat rekomendasi.');
    } finally {
      setLoading(false);
    }
  }, [skuId]);

  useEffect(() => { void load(); }, [load]);

  const togglePilih = (id: string) => {
    setPilih(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  if (!data) return <p className="text-[11px] text-slate-400">⏳ Menghitung rekomendasi harga…</p>;

  const belumAda = data.toko.filter(t => !t.sudahAda);
  const sudahAda = data.toko.filter(t => t.sudahAda);

  /** Simpan listing di toko-toko terpilih. */
  const tayangkan = async () => {
    if (pilih.size === 0) return;
    setProses(true); setHasil('');
    let ok = 0; let gagal = 0;
    try {
      for (const tokoMpId of pilih) {
        const t = data.toko.find(x => x.tokoMpId === tokoMpId);
        const hargaVal = Number(harga[tokoMpId] || 0);
        if (!t || hargaVal <= 0) { gagal++; continue; }
        try {
          const res = await fetch('/api/sku-toko-listing', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              skuId,
              tokoMpId,
              hargaReal: hargaVal,
              feePersen: t.feePersen,
              feeNominal: t.feeNominal,
              pajakPersen: t.pajakPersen,
              operasionalPersen: t.operasionalPersen,
              targetMargin: t.targetMargin,
              hpp: data.sku.hpp,
              tayang: true,
              sumber: 'manual',
            }),
          });
          if (!res.ok) { gagal++; continue; }
          ok++;
        } catch { gagal++; }
      }
      setHasil(`✅ ${ok} toko ditambahkan${gagal ? `, ${gagal} gagal` : ''}.`);
      setPilih(new Set());
      await load();
      onSelesai?.();
    } finally {
      setProses(false);
    }
  };

  return (
    <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-3">
      <button type="button" onClick={() => setBuka(!buka)} className="flex w-full items-center justify-between text-left">
        <span className="text-xs font-bold text-violet-800">
          🏪 Tayangkan ke Toko Lain ({belumAda.length} toko tersedia)
        </span>
        <span className="text-[11px] text-violet-600">{buka ? '▲ Tutup' : '▼ Buka'}</span>
      </button>

      <p className="mt-0.5 text-[10px] text-violet-700">
        Harga rekomendasi dari HPP {rupiah(data.sku.hpp)} + setelan fee, pajak, operasional &amp; target margin tiap toko.
      </p>

      {buka && (
        <div className="mt-2">
          {belumAda.length === 0 ? (
            <p className="rounded-lg bg-white px-2 py-2 text-[11px] text-slate-500">
              SKU ini sudah tayang di semua toko marketplace.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-violet-200 bg-white">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-violet-100 text-[10px] uppercase text-violet-800">
                  <tr>
                    <th className="px-2 py-1.5"></th>
                    <th className="px-2 py-1.5 font-semibold">Toko</th>
                    <th className="px-2 py-1.5 font-semibold">Setelan</th>
                    <th className="px-2 py-1.5 font-semibold">Rekomendasi</th>
                    <th className="px-2 py-1.5 font-semibold">Dipakai</th>
                    <th className="px-2 py-1.5 font-semibold">Laba</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-violet-50">
                  {belumAda.map(t => (
                    <tr key={t.tokoMpId} className={pilih.has(t.tokoMpId) ? 'bg-violet-50/60' : ''}>
                      <td className="px-2 py-1">
                        <input type="checkbox" aria-label={`Pilih ${t.tokoNama}`}
                          checked={pilih.has(t.tokoMpId)} onChange={() => togglePilih(t.tokoMpId)} className="rounded" />
                      </td>
                      <td className="px-2 py-1">
                        <span className="font-semibold text-slate-800">{t.marketplace}</span>
                        <span className="ml-1 text-[10px] text-slate-500">— {t.tokoNama}</span>
                      </td>
                      <td className="px-2 py-1 text-[9px] text-slate-500">
                        fee {t.feePersen}%{t.feeNominal ? `+${rupiah(t.feeNominal)}` : ''}
                        {t.pajakPersen > 0 && ` • pajak ${t.pajakPersen}%`}
                        {t.operasionalPersen > 0 && ` • ops ${t.operasionalPersen}%`}
                        {t.targetMargin > 0 && ` • margin ${t.targetMargin}%`}
                      </td>
                      <td className="px-2 py-1 font-semibold text-violet-700">
                        {t.hargaUsulan !== null ? rupiah(t.hargaUsulan) : <span className="text-slate-400">-</span>}
                      </td>
                      <td className="px-2 py-1">
                        <input type="number" value={harga[t.tokoMpId] || ''}
                          onChange={e => setHarga({ ...harga, [t.tokoMpId]: e.target.value })}
                          className="w-24 rounded border px-1.5 py-0.5 text-[11px]" placeholder="0" />
                      </td>
                      <td className={`px-2 py-1 text-[10px] font-semibold ${(t.labaUsulan ?? 0) >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                        {t.labaUsulan !== null ? rupiah(t.labaUsulan) : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {pilih.size > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-white px-2 py-1.5">
              <span className="text-[11px] font-semibold text-violet-700">{pilih.size} toko dipilih</span>
              <button type="button" onClick={() => void tayangkan()} disabled={proses}
                className="rounded-lg bg-violet-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-violet-700 disabled:opacity-50">
                {proses ? '⏳ Menyimpan…' : '✓ Tayangkan'}
              </button>
              <button type="button" onClick={() => setPilih(new Set())} className="text-[10px] text-slate-500">Batal</button>
            </div>
          )}

          {hasil && <p className="mt-1.5 rounded-lg bg-emerald-50 px-2 py-1.5 text-[10px] font-semibold text-emerald-700">{hasil}</p>}

          {sudahAda.length > 0 && (
            <div className="mt-2 border-t border-violet-200 pt-1.5">
              <p className="text-[10px] font-semibold text-slate-500">Sudah tayang di:</p>
              <div className="mt-0.5 flex flex-wrap gap-1">
                {sudahAda.map(t => (
                  <span key={t.tokoMpId} className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${t.tayangSekarang ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}>
                    {t.tayangSekarang ? '✅' : '⏸'} {t.marketplace} — {t.tokoNama}
                    {t.hargaSekarang !== null && ` (${rupiah(t.hargaSekarang)})`}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
