'use client';

import React, { useState, useCallback, useEffect } from 'react';
import { ModalForm, ModalConfirm } from './modals';

/** Kategori resmi dari /api/kategori-sub. */
interface KategoriResmi {
  id: string;
  kode: string;
  nama: string;
  urutan: number;
  sub: { id: string; kode: string; nama: string; urutan: number }[];
}

/** Kategori mentah (dari sku_master) yang belum terdaftar. */
interface KategoriMentah {
  nama: string;
  jumlahSku: number;
}

export function KategoriTab() {
  const [resmi, setResmi] = useState<KategoriResmi[]>([]);
  const [mentah, setMentah] = useState<KategoriMentah[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showTambahKategori, setShowTambahKategori] = useState(false);
  const [namaKategori, setNamaKategori] = useState('');
  const [formErr, setFormErr] = useState('');
  const [menyimpan, setMenyimpan] = useState(false);

  const [subTarget, setSubTarget] = useState<KategoriResmi | null>(null);
  const [namaSub, setNamaSub] = useState('');

  const [hapusId, setHapusId] = useState<{ id: string; jenis: 'kategori' | 'sub'; nama: string } | null>(null);

  const muat = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [r, m] = await Promise.all([
        fetch('/api/kategori-sub').then(x => (x.ok ? x.json() : [])),
        fetch('/api/kategori-sub?mentah=1').then(x => (x.ok ? x.json() : [])),
      ]);
      setResmi(Array.isArray(r) ? r : []);
      setMentah(Array.isArray(m) ? m : []);
    } catch {
      setError('Gagal memuat data kategori.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { muat(); }, [muat]);

  const tambahKategori = async () => {
    const nama = namaKategori.trim();
    if (!nama) { setFormErr('Nama kategori wajib diisi.'); return; }
    setMenyimpan(true);
    setFormErr('');
    try {
      const res = await fetch('/api/kategori-sub', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nama }),
      });
      if (!res.ok) { const j = await res.json().catch(() => ({})); setFormErr(j?.error || 'Gagal menambah kategori.'); return; }
      setNamaKategori('');
      setShowTambahKategori(false);
      await muat();
    } catch {
      setFormErr('Gagal menambah kategori.');
    } finally {
      setMenyimpan(false);
    }
  };

  const daftarkanMentah = async (nama: string) => {
    setMenyimpan(true);
    setError('');
    try {
      const res = await fetch('/api/kategori-sub', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nama }),
      });
      if (!res.ok) setError('Gagal mendaftarkan kategori.');
      await muat();
    } catch {
      setError('Gagal mendaftarkan kategori.');
    } finally {
      setMenyimpan(false);
    }
  };

  const tambahSub = async () => {
    const nama = namaSub.trim();
    if (!nama || !subTarget) { setFormErr('Nama sub kategori wajib diisi.'); return; }
    setMenyimpan(true);
    setFormErr('');
    try {
      const res = await fetch('/api/kategori-sub', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kategoriId: subTarget.id, nama }),
      });
      if (!res.ok) { const j = await res.json().catch(() => ({})); setFormErr(j?.error || 'Gagal menambah sub kategori.'); return; }
      setNamaSub('');
      setSubTarget(null);
      await muat();
    } catch {
      setFormErr('Gagal menambah sub kategori.');
    } finally {
      setMenyimpan(false);
    }
  };

  const hapus = async () => {
    if (!hapusId) return;
    setMenyimpan(true);
    try {
      const query = hapusId.jenis === 'sub' ? `?id=${encodeURIComponent(hapusId.id)}&jenis=sub` : `?id=${encodeURIComponent(hapusId.id)}`;
      await fetch(`/api/kategori-sub${query}`, { method: 'DELETE' });
      setHapusId(null);
      await muat();
    } catch {
      setError('Gagal menghapus.');
    } finally {
      setMenyimpan(false);
    }
  };

  if (loading) {
    return (
      <div>
        <div className="mb-1 h-1 w-16 rounded-full bg-gradient-to-r from-brand-500 to-brand-300" />
        <p className="text-sm text-slate-400">Memuat kategori…</p>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-1 h-1 w-16 rounded-full bg-gradient-to-r from-brand-500 to-brand-300" />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-800 sm:text-xl">🏷️ Kategori & Sub Kategori</h2>
          <p className="text-sm text-slate-500">
            Kategori <span className="font-semibold text-red-600">● merah</span> = terdaftar resmi & dipakai dropdown form SKU.
          </p>
        </div>
        <button
          onClick={() => { setNamaKategori(''); setFormErr(''); setShowTambahKategori(true); }}
          className="rounded-xl bg-brand-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-700"
        >
          + Tambah Kategori
        </button>
      </div>

      {error && <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
      {/* ── Kategori resmi ── */}
      <div className="mt-4">
        <h3 className="text-sm font-bold uppercase tracking-wide text-slate-500">
          📋 Kategori Resmi ({resmi.length})
        </h3>
        <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {resmi.length === 0 ? (
            <p className="col-span-full text-sm text-slate-400">Belum ada kategori terdaftar.</p>
          ) : resmi.map(k => (
            <div key={k.id} className="rounded-xl border border-red-200 bg-red-50/40 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="inline-block rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700">● Resmi</span>
                  <p className="mt-1 truncate font-semibold text-slate-800" title={k.nama}>{k.nama}</p>
                  <p className="text-[11px] text-slate-400">{k.sub.length} sub kategori</p>
                </div>
                <button
                  onClick={() => setHapusId({ id: k.id, jenis: 'kategori', nama: k.nama })}
                  className="shrink-0 rounded-lg bg-red-100 px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-200"
                  title="Hapus kategori"
                >
                  🗑️
                </button>
              </div>
              <ul className="mt-2 space-y-1">
                {k.sub.map(s => (
                  <li key={s.id} className="flex items-center justify-between gap-2 text-xs text-slate-600">
                    <span className="truncate" title={s.nama}>{s.nama}</span>
                    <button
                      onClick={() => setHapusId({ id: s.id, jenis: 'sub', nama: s.nama })}
                      className="shrink-0 text-slate-300 hover:text-red-500"
                      title="Hapus sub kategori"
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
              <button
                onClick={() => { setSubTarget(k); setNamaSub(''); setFormErr(''); }}
                className="mt-2 w-full rounded-lg border border-dashed border-red-300 px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50"
              >
                + Sub Kategori
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* ── Kategori mentah dari Excel ── */}
      <div className="mt-6">
        <h3 className="text-sm font-bold uppercase tracking-wide text-slate-500">
          ⚠️ Kategori Mentah (dari Excel, belum terdaftar) — {mentah.length}
        </h3>
        <p className="mt-1 text-xs text-slate-400">
          Nilai kolom kategori di SKU hasil upload yang belum ada di daftar resmi. Klik <strong>Daftarkan</strong> untuk menjadikannya kategori resmi.
        </p>
        <div className="mt-2 overflow-x-auto rounded-xl border border-slate-100">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-amber-50 text-xs uppercase text-amber-600">
                <th className="px-3 py-2 font-semibold">Nama Kategori</th>
                <th className="px-3 py-2 font-semibold text-right">Jumlah SKU</th>
                <th className="px-3 py-2 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50 bg-white">
              {mentah.length === 0 ? (
                <tr><td colSpan={3} className="py-6 text-center text-sm text-slate-400">Semua kategori SKU sudah terdaftar. 🎉</td></tr>
              ) : mentah.map(m => (
                <tr key={m.nama} className="hover:bg-amber-50/40">
                  <td className="px-3 py-2 font-medium text-slate-700">{m.nama}</td>
                  <td className="px-3 py-2 text-right text-slate-500">{m.jumlahSku.toLocaleString('id-ID')}</td>
                  <td className="px-3 py-2 text-right">
                    <button
                      onClick={() => daftarkanMentah(m.nama)}
                      disabled={menyimpan}
                      className="rounded-lg bg-brand-500 px-2.5 py-1 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                    >
                      Daftarkan
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>



      {/* ── Modal tambah kategori ── */}
      {showTambahKategori && (
        <ModalForm title="➕ Tambah Kategori" error={formErr} onCancel={() => setShowTambahKategori(false)} onSave={tambahKategori}>
          <input
            autoFocus
            value={namaKategori}
            onChange={e => setNamaKategori(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') tambahKategori(); }}
            placeholder="Nama kategori, mis. TOOLS"
            className="w-full rounded-xl border px-3 py-2 text-sm"
          />
        </ModalForm>
      )}

      {/* ── Modal tambah sub kategori ── */}
      {subTarget && (
        <ModalForm title={`➕ Sub Kategori — ${subTarget.nama}`} error={formErr} onCancel={() => setSubTarget(null)} onSave={tambahSub}>
          <input
            autoFocus
            value={namaSub}
            onChange={e => setNamaSub(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') tambahSub(); }}
            placeholder="Nama sub kategori"
            className="w-full rounded-xl border px-3 py-2 text-sm"
          />
        </ModalForm>
      )}

      {/* ── Modal hapus ── */}
      {hapusId && (
        <ModalConfirm
          title={hapusId.jenis === 'kategori' ? '🗑️ Hapus Kategori' : '🗑️ Hapus Sub Kategori'}
          msg={`Yakin hapus "${hapusId.nama}"?${hapusId.jenis === 'kategori' ? ' Sub kategorinya ikut terhapus.' : ''} SKU yang memakai nama ini tidak dihapus (nilainya tetap sebagai teks).`}
          onCancel={() => setHapusId(null)}
          onConfirm={hapus}
        />
      )}
    </div>
  );
}

