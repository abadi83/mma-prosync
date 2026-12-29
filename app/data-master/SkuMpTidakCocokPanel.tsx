'use client';

import { useCallback, useEffect, useState } from 'react';
import { rupiah } from '@/app/lib/skuTokoListing';

interface Item {
  id: string;
  tokoNama: string;
  marketplace: string;
  skuMp: string;
  skuIndukMp: string;
  namaMp: string;
  hargaReal: number;
  stok: number;
  tayang: boolean;
  terakhirLihat: string;
}

const fmtTanggal = (iso: string) => {
  if (!iso) return '-';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '-' : d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
};

/**
 * Panel SKU marketplace yang BELUM terdaftar di Master SKU.
 * Data tersimpan saat upload produk MP, sehingga bisa ditindaklanjuti kapan saja.
 */
export function SkuMpTidakCocokPanel() {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [cari, setCari] = useState('');
  const [buka, setBuka] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const res = await fetch('/api/sku-mp-tidak-cocok');
      if (!res.ok) throw new Error('gagal');
      const data = await res.json();
      setItems(Array.isArray(data) ? data : []);
    } catch {
      setErr('Gagal memuat daftar SKU MP yang belum terdaftar.');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const abaikan = async (id: string) => {
    try {
      const res = await fetch(`/api/sku-mp-tidak-cocok?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) setItems(prev => prev.filter(i => i.id !== id));
    } catch { /* diamkan */ }
  };

  const q = cari.toLowerCase().trim();
  const tampil = q
    ? items.filter(i => i.skuMp.toLowerCase().includes(q) || i.namaMp.toLowerCase().includes(q) || i.marketplace.toLowerCase().includes(q))
    : items;

  const perMp = items.reduce<Record<string, number>>((acc, i) => {
    acc[i.marketplace] = (acc[i.marketplace] || 0) + 1;
    return acc;
  }, {});

  if (items.length === 0 && !loading && !err) return null;

  return (
    <div className="mb-4 rounded-2xl border border-amber-300 bg-amber-50/60 p-3">
      <button type="button" onClick={() => setBuka(!buka)} className="flex w-full items-center justify-between text-left">
        <span className="text-xs font-bold text-amber-800">
          ⚠️ {items.length} SKU ada di Marketplace tapi BELUM terdaftar di Master SKU
        </span>
        <span className="text-[11px] text-amber-600">{buka ? '▲ Tutup' : '▼ Lihat'}</span>
      </button>

      <p className="mt-0.5 text-[10px] text-amber-700">
        Tersimpan otomatis saat upload produk MP. Tambahkan SKU-nya ke Master Data, lalu upload ulang.
      </p>

      {Object.keys(perMp).length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {Object.entries(perMp).map(([mp, n]) => (
            <span key={mp} className="rounded-full bg-amber-200/70 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
              {mp}: {n}
            </span>
          ))}
        </div>
      )}

      {err && <p className="mt-2 rounded-lg bg-red-50 px-2 py-1.5 text-[11px] text-red-600">{err}</p>}

      {buka && (
        <div className="mt-2">
          <div className="flex items-center gap-2">
            <input value={cari} onChange={e => setCari(e.target.value)} placeholder="🔍 Cari SKU / nama / marketplace…"
              className="flex-1 rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs focus:border-amber-500 focus:outline-none" />
            <button type="button" onClick={() => void load()} className="rounded-lg bg-amber-200 px-2 py-1 text-[10px] font-semibold text-amber-800 hover:bg-amber-300">⟳</button>
          </div>

          {loading ? (
            <p className="mt-2 text-[11px] text-amber-700">⏳ Memuat…</p>
          ) : (
            <div className="mt-1.5 max-h-64 overflow-y-auto rounded-lg border border-amber-200 bg-white">
              <table className="w-full text-left text-[11px]">
                <thead className="sticky top-0 bg-amber-100 text-[10px] uppercase text-amber-800">
                  <tr>
                    <th className="px-2 py-1.5 font-semibold">SKU MP</th>
                    <th className="px-2 py-1.5 font-semibold">Nama</th>
                    <th className="px-2 py-1.5 font-semibold">Toko</th>
                    <th className="px-2 py-1.5 font-semibold">Harga</th>
                    <th className="px-2 py-1.5 font-semibold">Lihat</th>
                    <th className="px-2 py-1.5"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-amber-50">
                  {tampil.length === 0 ? (
                    <tr><td colSpan={6} className="px-2 py-4 text-center text-amber-600">Tidak ada yang cocok dengan pencarian.</td></tr>
                  ) : tampil.map(i => (
                    <tr key={i.id}>
                      <td className="px-2 py-1 font-mono text-[10px] font-semibold text-slate-800">
                        {i.skuMp}
                        {i.skuIndukMp && <span className="ml-1 text-[9px] font-normal text-slate-400">← {i.skuIndukMp}</span>}
                      </td>
                      <td className="max-w-[220px] truncate px-2 py-1 text-slate-600" title={i.namaMp}>{i.namaMp || '-'}</td>
                      <td className="px-2 py-1 text-[10px] text-slate-500">{i.marketplace} — {i.tokoNama}</td>
                      <td className="px-2 py-1 font-semibold text-amber-800">{rupiah(i.hargaReal)}</td>
                      <td className="px-2 py-1 text-[10px] text-slate-400">{fmtTanggal(i.terakhirLihat)}</td>
                      <td className="px-2 py-1">
                        <button type="button" onClick={() => void abaikan(i.id)} title="Abaikan SKU ini"
                          className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 hover:bg-red-100 hover:text-red-600">✕</button>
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
