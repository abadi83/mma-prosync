'use client';

import { useCallback, useEffect, useState } from 'react';
import { rupiah } from '@/app/lib/skuTokoListing';
import { SkuProduksiForm } from './SkuProduksiForm';
import { PilihBahanMaster, OpsiBahan } from './PilihBahanMaster';

interface Toko {
  id: string; nama: string; marketplace: string;
  persenFee?: number; feeLain?: number; feeNominal?: number;
  targetMargin?: number; pajakPersen?: number; operasionalPersen?: number;
}

/** Ringkasan satu SKU produksi (bentuk dari GET /api/sku-komponen). */
interface RingkasProduksi {
  id: string;
  sku: string;
  nama: string;
  kategori: string;
  satuan: string;
  hargaBeli: number;
  hppProduksi: number;
  hargaJual: number;
  jumlahKomponen: number;
  perluTinjau: boolean;
  stok: number;
  aktif: number;
}

/**
 * Tab 🔧 SKU Produksi — daftar + form tambah/edit SKU olahan/produksi.
 * Komponen bisa dari SKU Master (harga auto) atau bahan manual bebas.
 */
export function SkuProduksiTab({ tokoList }: { tokoList: Toko[] }) {
  const [daftar, setDaftar] = useState<RingkasProduksi[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [mode, setMode] = useState<'daftar' | 'form'>('daftar');
  /** SKU produksi yang sedang diedit (null = tambah baru). */
  const [editId, setEditId] = useState<string | null>(null);
  /** SKU yang sedang dikonfirmasi untuk dihapus. */
  const [hapusId, setHapusId] = useState<string | null>(null);
  const [menghapus, setMenghapus] = useState(false);
  const [pilihExisting, setPilihExisting] = useState(false);
  const [skuExisting, setSkuExisting] = useState<OpsiBahan[]>([]);
  const [loadingExisting, setLoadingExisting] = useState(false);
  const [existingId, setExistingId] = useState<string | null>(null);

  const bukaExisting = async () => {
    setPilihExisting(true); setLoadingExisting(true); setErr('');
    try {
      const res = await fetch('/api/sku-master');
      if (!res.ok) throw new Error('gagal');
      const data = await res.json();
      if (!Array.isArray(data)) throw new Error('gagal');
      setSkuExisting(data.filter((item: OpsiBahan & { skuProduksi?: boolean }) => !item.skuProduksi));
    } catch {
      setSkuExisting([]); setErr('Gagal memuat daftar SKU existing. Coba lagi.');
    } finally {
      setLoadingExisting(false);
    }
  };

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const res = await fetch('/api/sku-komponen');
      if (!res.ok) throw new Error('gagal');
      const d = await res.json();
      setDaftar(Array.isArray(d) ? d : []);
    } catch {
      setErr('Gagal memuat daftar SKU produksi.');
      setDaftar([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  /** Hapus SKU produksi (SKU + seluruh komponennya, cascade di DB). */
  const hapus = async (id: string) => {
    setMenghapus(true); setErr('');
    try {
      const res = await fetch(`/api/sku-master?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        setErr(e?.error || 'Gagal menghapus SKU produksi.');
        return;
      }
      setHapusId(null);
      await load();
    } catch {
      setErr('Gagal menghapus SKU produksi.');
    } finally {
      setMenghapus(false);
    }
  };

  if (mode === 'form') {
    return <SkuProduksiForm
      tokoList={tokoList}
      editId={editId}
      dariExisting={Boolean(existingId)}
      onSelesai={() => { setMode('daftar'); setEditId(null); setExistingId(null); void load(); }}
      onBatal={() => { setMode('daftar'); setEditId(null); setExistingId(null); }} />;
  }

  return (
    <div>
      <div className="mb-1 h-1 w-16 rounded-full bg-gradient-to-r from-brand-500 to-brand-300" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-800 sm:text-xl">🔧 SKU Produksi</h2>
          <p className="text-sm text-slate-500">
            Produk rakitan: komponen bahan + biaya jasa → HPP → rekomendasi harga jual.
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => void bukaExisting()} className="rounded-xl bg-violet-100 px-3 py-1.5 text-sm font-semibold text-violet-700 hover:bg-violet-200">Pilih SKU Existing</button>
          <button onClick={() => { setEditId(null); setMode('form'); }} className="rounded-xl bg-brand-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-700">+ Tambah SKU Produksi</button>
          <button onClick={() => void load()} className="rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-600 hover:bg-slate-200">⟳</button>
        </div>
      </div>

      {err && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{err}</p>}
      {pilihExisting && (
        <div className="mt-3 rounded-xl border border-violet-200 bg-violet-50 p-3">
          <p className="mb-2 text-sm font-semibold text-violet-800">Cari SKU existing untuk dijadikan SKU Produksi</p>
          {loadingExisting ? <p className="text-sm text-slate-500">Memuat SKU…</p> : (
            <PilihBahanMaster opsi={skuExisting} value="" label="" placeholder="Ketik kode / nama SKU…"
              onPilih={(id) => { if (id) { setExistingId(id); setEditId(id); setPilihExisting(false); setMode('form'); } }} />
          )}
          <button type="button" onClick={() => setPilihExisting(false)} className="mt-2 text-xs font-semibold text-slate-600">Batal</button>
        </div>
      )}

      {loading ? (
        <p className="mt-4 text-center text-sm text-slate-400">⏳ Memuat…</p>
      ) : daftar.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
          Belum ada SKU produksi. Klik <strong>+ Tambah SKU Produksi</strong> untuk mulai.
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto rounded-xl border border-slate-100">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-brand-50 text-[11px] uppercase text-brand-500">
                <th className="px-3 py-2 font-semibold">SKU</th>
                <th className="px-3 py-2 font-semibold">Nama Produk</th>
                <th className="px-3 py-2 font-semibold">Komponen</th>
                <th className="px-3 py-2 font-semibold">Total HPP</th>
                <th className="px-3 py-2 font-semibold">Harga Jual</th>
                <th className="px-3 py-2 font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50 bg-white">
              {daftar.map((d, i) => (
                <tr key={d.id} className={i % 2 === 0 ? 'bg-white' : 'bg-slate-50/30'}>
                  <td className="px-3 py-2 font-mono text-[11px] font-semibold text-brand-700">
                    {d.perluTinjau
                      ? <span title="Harga bahan berubah sejak HPP dihitung — buka Edit untuk memperbarui HPP.">⚠️ </span>
                      : '🔧 '}{d.sku}
                  </td>
                  <td className="px-3 py-2 text-slate-700">{d.nama}</td>
                  <td className="px-3 py-2 text-slate-500">{d.jumlahKomponen} item</td>
                  <td className="px-3 py-2 font-semibold text-slate-800">{rupiah(d.hppProduksi)}</td>
                  <td className="px-3 py-2 font-semibold text-brand-700">{rupiah(d.hargaJual)}</td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      <button onClick={() => { setEditId(d.id); setMode('form'); }}
                        className="rounded-lg bg-brand-100 px-2 py-1 text-[11px] font-semibold text-brand-700 hover:bg-brand-200">✏️ Edit</button>
                      <button onClick={() => setHapusId(d.id)}
                        className="rounded-lg bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-100">🗑 Hapus</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {hapusId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-xl">
            <p className="text-sm font-bold text-slate-800">Hapus SKU produksi ini?</p>
            <p className="mt-1 text-xs text-slate-500">
              <strong>{daftar.find(d => d.id === hapusId)?.nama || ''}</strong>{' '}
              ({daftar.find(d => d.id === hapusId)?.sku || ''}) beserta seluruh komponennya akan dihapus.
              Tindakan ini tidak bisa dibatalkan.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setHapusId(null)} disabled={menghapus}
                className="rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-600 disabled:opacity-50">Batal</button>
              <button onClick={() => void hapus(hapusId)} disabled={menghapus}
                className="rounded-xl bg-red-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">
                {menghapus ? '⏳ Menghapus…' : 'Ya, hapus'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
