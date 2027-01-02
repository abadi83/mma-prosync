'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { rupiah } from '@/app/lib/skuTokoListing';

interface Task {
  id: string; listingId: string | null; skuId: string | null; sku: string; namaProduk: string;
  tokoMpId: string | null; marketplace: string; tokoNama: string;
  hargaMp: number; hargaSistem: number; hargaRekomendasi: number;
  jenis: 'harga' | 'diskon'; diskonTargetPersen: number;
  status: 'todo' | 'doing' | 'done' | 'skipped';
  assignedTo: string; completedAt: string | null; completedBy: string | null;
  hargaFinal: number | null; sinkron: boolean; catatan: string; buktiUrl: string; createdAt: string;
}

interface Kandidat {
  listingId: string; skuId: string; sku: string; namaProduk: string;
  tokoMpId: string; marketplace: string; tokoNama: string; hargaMp: number; hargaSistem: number;
}

interface KandidatDiskon {
  listingId: string; skuId: string; sku: string; namaProduk: string;
  tokoMpId: string; marketplace: string; tokoNama: string; diskonSistem: number; diskonTerpasang: number;
}

const WARNA_STATUS: Record<string, string> = {
  todo: 'bg-amber-100 text-amber-700',
  doing: 'bg-blue-100 text-blue-700',
  done: 'bg-emerald-100 text-emerald-700',
  skipped: 'bg-slate-200 text-slate-600',
};

/**
 * Task Perubahan Harga Jual berbasis DATABASE (mengganti localStorage lama).
 * Sumber: sku_toko_listing (harga MP vs harga sistem). Dua arah dengan Master SKU.
 */
export default function TaskHargaDbTab() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [kandidat, setKandidat] = useState<Kandidat[]>([]);
  const [kandidatDiskon, setKandidatDiskon] = useState<KandidatDiskon[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [view, setView] = useState<'tasks' | 'kandidat' | 'diskon' | 'history'>('tasks');
  const [filterStatus, setFilterStatus] = useState('semua');
  const [search, setSearch] = useState('');
  const [pilih, setPilih] = useState<Set<string>>(new Set());
  const [proses, setProses] = useState(false);
  const [selesai, setSelesai] = useState<Task | null>(null);
  const [hargaFinal, setHargaFinal] = useState('');
  const [buktiUrl, setBuktiUrl] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const [t, k, d, h] = await Promise.all([
        fetch('/api/task-harga').then(r => r.json()),
        fetch('/api/task-harga?kandidat=1').then(r => r.json()),
        fetch('/api/task-harga?diskon=1').then(r => r.json()),
        fetch('/api/task-harga?history=1').then(r => r.json()),
      ]);
      setTasks(Array.isArray(t) ? t : []);
      setKandidat(Array.isArray(k) ? k : []);
      setKandidatDiskon(Array.isArray(d) ? d : []);
      setHistory(Array.isArray(h) ? h : []);
    } catch {
      setErr('Gagal memuat data task harga.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const konfirmasi = async (ids: string[]) => {
    if (ids.length === 0) return;
    setProses(true); setErr('');
    try {
      const res = await fetch('/api/task-harga', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aksi: 'konfirmasi', listingIds: ids }) });
      const d = await res.json();
      if (!res.ok) { setErr(d?.error || 'Gagal konfirmasi.'); return; }
      setPilih(new Set());
      await load();
    } catch { setErr('Gagal konfirmasi.'); } finally { setProses(false); }
  };

  const konfirmasiDiskon = async (ids: string[]) => {
    if (ids.length === 0) return;
    setProses(true); setErr('');
    try {
      const res = await fetch('/api/task-harga', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aksi: 'konfirmasi-diskon', listingIds: ids }) });
      const d = await res.json();
      if (!res.ok) { setErr(d?.error || 'Gagal konfirmasi diskon.'); return; }
      setPilih(new Set());
      await load();
    } catch { setErr('Gagal konfirmasi diskon.'); } finally { setProses(false); }
  };

  const start = async (id: string) => {
    await fetch('/api/task-harga', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aksi: 'start', taskId: id }) });
    await load();
  };

  const complete = async () => {
    if (!selesai) return;
    if (!buktiUrl.trim() || !/^https?:\/\//.test(buktiUrl.trim())) { setErr('Isi URL bukti valid.'); return; }
    setProses(true);
    try {
      await fetch('/api/task-harga', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aksi: 'complete', taskId: selesai.id, hargaFinal: Number(hargaFinal) || selesai.hargaSistem, buktiUrl, catatan: '' }) });
      setSelesai(null); setHargaFinal(''); setBuktiUrl('');
      await load();
    } catch { setErr('Gagal menyelesaikan.'); } finally { setProses(false); }
  };

  const skip = async (id: string) => {
    await fetch('/api/task-harga', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aksi: 'skip', taskId: id }) });
    await load();
  };

  const toggle = (id: string) => setPilih(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const filtered = useMemo(() => tasks.filter(t => {
    if (filterStatus !== 'semua' && t.status !== filterStatus) return false;
    if (search && !`${t.sku} ${t.namaProduk}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  }), [tasks, filterStatus, search]);

  const stats = useMemo(() => ({
    todo: tasks.filter(t => t.status === 'todo').length,
    doing: tasks.filter(t => t.status === 'doing').length,
    done: tasks.filter(t => t.status === 'done').length,
    kandidat: kandidat.length,
    diskon: kandidatDiskon.length,
  }), [tasks, kandidat, kandidatDiskon]);
  if (loading) return <p className="mt-4 text-center text-sm text-slate-400">⏳ Memuat task…</p>;

  return (
    <div>
      <div className="mb-1 h-1 w-16 rounded-full bg-gradient-to-r from-emerald-500 to-emerald-300" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-800 sm:text-xl">📋 Task Perubahan Harga Jual</h2>
          <p className="text-sm text-slate-500">
            {stats.kandidat} perlu update harga • {stats.diskon} perlu diskon • {stats.todo} menunggu • {stats.doing} dikerjakan • {stats.done} selesai
          </p>
        </div>
        <div className="flex gap-1 rounded-xl bg-white p-1 shadow-sm">
          {(['tasks', 'kandidat', 'diskon', 'history'] as const).map(v => (
            <button key={v} onClick={() => setView(v)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${view === v ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-emerald-50'}`}>
              {v === 'tasks' ? 'Task' : v === 'kandidat' ? `Perlu Harga (${stats.kandidat})` : v === 'diskon' ? `Perlu Diskon (${stats.diskon})` : 'Riwayat'}
            </button>
          ))}
        </div>
      </div>

      {err && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{err}</p>}

      {view === 'kandidat' && (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/40 p-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-amber-800">⚠ SKU yang harganya belum sinkron dengan rekomendasi sistem</p>
            <button disabled={pilih.size === 0 || proses} onClick={() => void konfirmasi([...pilih])}
              className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50">
              {proses ? '⏳' : `Konfirmasi ${pilih.size} ke Task`}
            </button>
          </div>
          <div className="mt-2 overflow-x-auto rounded-lg border border-amber-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-amber-100 text-[10px] uppercase text-amber-700">
                <tr><th className="px-2 py-1.5"></th><th className="px-2 py-1.5">SKU</th><th className="px-2 py-1.5">Toko</th><th className="px-2 py-1.5">Harga MP</th><th className="px-2 py-1.5">Harga Sistem</th><th className="px-2 py-1.5">Selisih</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {kandidat.map(k => (
                  <tr key={k.listingId} className={pilih.has(k.listingId) ? 'bg-amber-50/60' : ''}>
                    <td className="px-2 py-1.5"><input type="checkbox" checked={pilih.has(k.listingId)} onChange={() => toggle(k.listingId)} /></td>
                    <td className="px-2 py-1.5 font-mono text-[11px] font-semibold text-brand-700">{k.sku}<div className="truncate text-[10px] font-normal text-slate-500">{k.namaProduk}</div></td>
                    <td className="px-2 py-1.5 text-slate-600">{k.marketplace} — {k.tokoNama}</td>
                    <td className="px-2 py-1.5 font-semibold text-slate-700">{rupiah(k.hargaMp)}</td>
                    <td className="px-2 py-1.5 font-semibold text-emerald-700">{rupiah(k.hargaSistem)}</td>
                    <td className={`px-2 py-1.5 font-bold ${k.hargaMp > k.hargaSistem ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {k.hargaMp - k.hargaSistem > 0 ? '▲' : '▼'} {rupiah(Math.abs(k.hargaMp - k.hargaSistem))}
                    </td>
                  </tr>
                ))}
                {kandidat.length === 0 && <tr><td colSpan={6} className="px-2 py-6 text-center text-slate-400">✅ Semua SKU sudah sinkron.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {view === 'diskon' && (
        <div className="mt-3 rounded-xl border border-orange-200 bg-orange-50/40 p-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-orange-800">🏷 SKU yang perlu dipasang diskon di MP (target diskon dari pusat)</p>
            <button disabled={pilih.size === 0 || proses} onClick={() => void konfirmasiDiskon([...pilih])}
              className="rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50">
              {proses ? '⏳' : `Konfirmasi ${pilih.size} ke Task Diskon`}
            </button>
          </div>
          <div className="mt-2 overflow-x-auto rounded-lg border border-orange-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-orange-100 text-[10px] uppercase text-orange-700">
                <tr><th className="px-2 py-1.5"></th><th className="px-2 py-1.5">SKU</th><th className="px-2 py-1.5">Toko</th><th className="px-2 py-1.5">Diskon Target</th><th className="px-2 py-1.5">Terpasang</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {kandidatDiskon.map(k => (
                  <tr key={k.listingId} className={pilih.has(k.listingId) ? 'bg-orange-50/60' : ''}>
                    <td className="px-2 py-1.5"><input type="checkbox" checked={pilih.has(k.listingId)} onChange={() => toggle(k.listingId)} /></td>
                    <td className="px-2 py-1.5 font-mono text-[11px] font-semibold text-brand-700">{k.sku}<div className="truncate text-[10px] font-normal text-slate-500">{k.namaProduk}</div></td>
                    <td className="px-2 py-1.5 text-slate-600">{k.marketplace} — {k.tokoNama}</td>
                    <td className="px-2 py-1.5 font-semibold text-orange-700">{k.diskonSistem}%</td>
                    <td className="px-2 py-1.5 text-slate-500">{k.diskonTerpasang}%</td>
                  </tr>
                ))}
                {kandidatDiskon.length === 0 && <tr><td colSpan={5} className="px-2 py-6 text-center text-slate-400">Tidak ada diskon yang perlu dipasang.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {view === 'tasks' && (
        <div className="mt-3">
          <div className="flex flex-wrap items-center gap-2">
            <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className="rounded-lg border px-2 py-1 text-xs">
              {['semua', 'todo', 'doing', 'done', 'skipped'].map(s => <option key={s} value={s}>{s === 'semua' ? 'Semua status' : s}</option>)}
            </select>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="🔍 Cari SKU / nama…" className="rounded-lg border px-2 py-1 text-xs" />
          </div>
          <div className="mt-2 overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-emerald-50 text-[10px] uppercase text-emerald-700">
                <tr><th className="px-2 py-1.5">SKU</th><th className="px-2 py-1.5">Toko</th><th className="px-2 py-1.5">MP → Sistem</th><th className="px-2 py-1.5">Status</th><th className="px-2 py-1.5">Sinkron</th><th className="px-2 py-1.5">Aksi</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map(t => (
                  <tr key={t.id}>
                    <td className="px-2 py-1.5 font-mono text-[11px] font-semibold text-brand-700">{t.sku}<div className="truncate text-[10px] font-normal text-slate-500">{t.namaProduk}</div></td>
                    <td className="px-2 py-1.5 text-slate-600">{t.marketplace} — {t.tokoNama}</td>
                    <td className="px-2 py-1.5 text-slate-700">
                      {t.jenis === 'diskon'
                        ? <span className="font-semibold text-orange-700">Pasang diskon {t.diskonTargetPersen}%</span>
                        : <>{rupiah(t.hargaMp)} → <span className="font-semibold text-emerald-700">{rupiah(t.hargaSistem)}</span></>}
                    </td>
                    <td className="px-2 py-1.5">
                      <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${t.jenis === 'diskon' ? 'bg-orange-100 text-orange-700' : ''}`}>{t.jenis === 'diskon' ? '🏷 Diskon' : ''}</span>
                      <span className={`ml-1 rounded-full px-1.5 py-0.5 text-[9px] font-bold ${WARNA_STATUS[t.status]}`}>{t.status}</span>
                    </td>
                    <td className="px-2 py-1.5">{t.sinkron ? <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700">✅ Sinkron</span> : <span className="text-[10px] text-slate-400">—</span>}</td>
                    <td className="px-2 py-1.5">
                      {t.status === 'todo' && <button onClick={() => void start(t.id)} className="rounded bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white">Mulai</button>}
                      {t.status === 'doing' && <button onClick={() => { setSelesai(t); setHargaFinal(String(t.hargaSistem || t.diskonTargetPersen)); }} className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">Selesai</button>}
                      {t.status === 'todo' && <button onClick={() => void skip(t.id)} className="ml-1 rounded bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600">Lewati</button>}
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && <tr><td colSpan={6} className="px-2 py-6 text-center text-slate-400">Belum ada task.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {view === 'history' && (
        <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
              <tr><th className="px-2 py-1.5">SKU</th><th className="px-2 py-1.5">Toko</th><th className="px-2 py-1.5">Lama → Baru</th><th className="px-2 py-1.5">Oleh</th><th className="px-2 py-1.5">Tanggal</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.map(h => (
                <tr key={h.id}>
                  <td className="px-2 py-1.5 font-mono text-[11px] font-semibold text-brand-700">{h.sku}</td>
                  <td className="px-2 py-1.5 text-slate-600">{h.marketplace} — {h.tokoNama}</td>
                  <td className="px-2 py-1.5 text-slate-700">{rupiah(h.hargaLama)} → <span className="font-semibold">{rupiah(h.hargaBaru)}</span></td>
                  <td className="px-2 py-1.5 text-slate-500">{h.diubahOleh || '-'}</td>
                  <td className="px-2 py-1.5 text-slate-500">{h.tanggal || '-'}</td>
                </tr>
              ))}
              {history.length === 0 && <tr><td colSpan={5} className="px-2 py-6 text-center text-slate-400">Belum ada riwayat.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {selesai && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-xl">
            <p className="text-sm font-bold text-slate-800">Selesaikan task — {selesai.sku}</p>
            <p className="mt-1 text-xs text-slate-500">{selesai.marketplace} — {selesai.tokoNama} · harga sistem {rupiah(selesai.hargaSistem)}</p>
            <label className="mt-2 flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-slate-600">Harga final di MP (Rp)</span>
              <input type="number" value={hargaFinal} onChange={e => setHargaFinal(e.target.value)} className="rounded-lg border px-2 py-1.5 text-sm" />
              {Number(hargaFinal) === selesai.hargaSistem && Number(hargaFinal) > 0 && <span className="text-[10px] text-emerald-600">✓ Sama dengan rekomendasi — akan ditandai Sinkron.</span>}
            </label>
            <label className="mt-2 flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-slate-600">URL bukti (http/https)</span>
              <input value={buktiUrl} onChange={e => setBuktiUrl(e.target.value)} placeholder="https://…" className="rounded-lg border px-2 py-1.5 text-sm" />
            </label>
            <div className="mt-3 flex justify-end gap-2">
              <button onClick={() => setSelesai(null)} className="rounded-lg bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-600">Batal</button>
              <button onClick={() => void complete()} disabled={proses} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">{proses ? '⏳' : '✓ Selesai'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

