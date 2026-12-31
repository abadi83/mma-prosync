'use client';

import React, { useMemo, useState } from 'react';
import TabelScrollAtas from '@/app/components/TabelScrollAtas';
import { BadgeProduksi } from '@/app/data-master/BadgeProduksi';

interface StokItem {
  sku?: string;
  nama: string;
  stok: number;
  nilai: number;
  kategori: string;
  hpp?: number;
  stokMinimum?: number;
  /** Selisih hasil opname terakhir untuk SKU ini (0 = cocok / belum pernah opname). */
  selisihOpnameTerakhir?: number;
  /** TRUE bila SKU ini hasil produksi/rakitan (badge 🔧). */
  skuProduksi?: boolean;
  /** HPP hasil hitung komponen + jasa (khusus SKU produksi). */
  hppProduksi?: number;
}

export interface LaporanStokData {
  totalItem: number;
  totalNilai: number;
  totalStokMenipis?: number;
  /** Jumlah SKU produksi/rakitan (untuk badge filter ringkas). */
  totalSkuProduksi?: number;
  /** Tanggal (YYYY-MM-DD) sesi stok opname terakhir, null bila belum pernah. */
  opnameTerakhir?: string | null;
  /** Total nilai selisih opname terakhir (minus = stok kurang). */
  nilaiSelisihOpnameTerakhir?: number;
  items: StokItem[];
}

interface Props {
  data: LaporanStokData;
  periode: string;
}

/** Pilihan urutan: "terbanyak" = menurun (paling besar di atas). */
type Urutan = 'nama' | 'stok-terbanyak' | 'stok-tersedikit' | 'nilai-terbanyak' | 'nilai-tersedikit';

const OPSI_URUTAN: { key: Urutan; label: string }[] = [
  { key: 'nama', label: 'Nama A–Z' },
  { key: 'stok-terbanyak', label: 'Stok Terbanyak' },
  { key: 'stok-tersedikit', label: 'Stok Tersedikit' },
  { key: 'nilai-terbanyak', label: 'Nilai Terbanyak' },
  { key: 'nilai-tersedikit', label: 'Nilai Tersedikit' },
];

/** Batas baris yang dirender sekaligus — katalog bisa ribuan SKU. */
const BATAS_RENDER = 300;

export function LaporanStokReport({ data, periode }: Props) {
  const [urutan, setUrutan] = useState<Urutan>('nama');
  const [search, setSearch] = useState('');
  /** Filter ringkas: semua SKU / hanya produksi / hanya bukan produksi. */
  const [tipe, setTipe] = useState<'semua' | 'produksi' | 'biasa'>('semua');
  /** Filter tambahan: hanya tampilkan SKU yang stoknya di bawah minimum. */
  const [hanyaMenipis, setHanyaMenipis] = useState(false);

  const jumlahProduksi = data.totalSkuProduksi ?? data.items.filter(i => i.skuProduksi).length;

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    const list = data.items.filter((item) => {
      if (tipe === 'produksi' && !item.skuProduksi) return false;
      if (tipe === 'biasa' && item.skuProduksi) return false;
      if (hanyaMenipis && !(item.stok < (item.stokMinimum ?? 0))) return false;
      if (!q) return true;
      return (
        item.nama.toLowerCase().includes(q) ||
        item.kategori.toLowerCase().includes(q) ||
        String(item.sku || '').toLowerCase().includes(q)
      );
    });

    const urut = [...list];
    if (urutan === 'nama') {
      urut.sort((a, b) => a.nama.localeCompare(b.nama) || String(a.sku).localeCompare(String(b.sku)));
    } else if (urutan === 'stok-terbanyak') {
      urut.sort((a, b) => b.stok - a.stok || a.nama.localeCompare(b.nama));
    } else if (urutan === 'stok-tersedikit') {
      urut.sort((a, b) => a.stok - b.stok || a.nama.localeCompare(b.nama));
    } else if (urutan === 'nilai-terbanyak') {
      urut.sort((a, b) => b.nilai - a.nilai || a.nama.localeCompare(b.nama));
    } else {
      urut.sort((a, b) => a.nilai - b.nilai || a.nama.localeCompare(b.nama));
    }
    return urut;
  }, [data.items, search, tipe, hanyaMenipis, urutan]);

  const tampil = useMemo(() => filtered.slice(0, BATAS_RENDER), [filtered]);
  const adaFilter = Boolean(search.trim()) || tipe !== 'semua' || hanyaMenipis;
  const maxNilai = Math.max(...data.items.map((i) => i.nilai), 1);
  const totalMenipis = data.totalStokMenipis ?? data.items.filter(i => i.stok < (i.stokMinimum ?? 0)).length;

  return (
    <div>
      <div className="mb-1 h-1 w-16 rounded-full bg-gradient-to-r from-brand-500 to-brand-300" />
      <h2 className="text-lg font-bold text-slate-800 sm:text-xl">
        📦 Laporan Stok — {periode}
      </h2>

      {/* Ringkasan */}
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl bg-gradient-to-br from-brand-50 to-brand-100 p-4 text-center shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-500">Total Item</p>
          <p className="mt-1 text-2xl font-bold text-brand-700">{data.totalItem}</p>
        </div>
        <div className="rounded-2xl bg-gradient-to-br from-emerald-50 to-emerald-100 p-4 text-center shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-500">Total Nilai Inventaris</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">Rp {data.totalNilai.toLocaleString('id-ID')}</p>
        </div>
        <div className={`rounded-2xl bg-gradient-to-br p-4 text-center shadow-sm ${totalMenipis > 0 ? 'from-red-50 to-red-100' : 'from-slate-50 to-slate-100'}`}>
          <p className={`text-xs font-semibold uppercase tracking-wide ${totalMenipis > 0 ? 'text-red-500' : 'text-slate-500'}`}>Stok Menipis</p>
          <p className={`mt-1 text-2xl font-bold ${totalMenipis > 0 ? 'text-red-600' : 'text-slate-600'}`}>{totalMenipis}</p>
        </div>
      </div>

      {/* Konteks stok opname — penanda angka stok ini sudah diverifikasi fisik atau belum */}
      <div className={`mt-3 rounded-xl border p-3 text-xs ${data.opnameTerakhir ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-700'}`}>
        {data.opnameTerakhir ? (
          <>
            ✅ Stok fisik terakhir di-opname pada <strong>{data.opnameTerakhir}</strong>.
            {(data.nilaiSelisihOpnameTerakhir ?? 0) !== 0 && (
              <> Nilai selisih saat itu <strong>{data.nilaiSelisihOpnameTerakhir! < 0 ? '−' : '+'} Rp {Math.abs(data.nilaiSelisihOpnameTerakhir!).toLocaleString('id-ID')}</strong> (minus = stok kurang).</>
            )}
          </>
        ) : (
          <>⚠️ <strong>Belum pernah ada stok opname.</strong> Angka di bawah adalah stok sistem — lakukan Stok Opname di menu Inventory untuk memverifikasi fisik.</>
        )}
      </div>

      {/* Pencarian & filter */}
      <div className="mt-4 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="🔍 Cari SKU / nama / kategori…"
            aria-label="Cari SKU, nama, atau kategori"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none sm:max-w-xs"
          />
          <select
            value={urutan}
            onChange={(e) => setUrutan(e.target.value as Urutan)}
            aria-label="Urutkan laporan stok"
            className="rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-600 focus:border-brand-500 focus:outline-none"
          >
            {OPSI_URUTAN.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </select>
          <span className="text-xs text-slate-400">
            {adaFilter ? `${filtered.length} dari ${data.items.length} SKU` : `${data.items.length} SKU`}
          </span>
          {adaFilter && (
            <button
              type="button"
              onClick={() => { setSearch(''); setTipe('semua'); setHanyaMenipis(false); }}
              className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-200"
            >✕ Reset filter</button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTipe('semua')}
            aria-pressed={tipe === 'semua'}
            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${tipe === 'semua' ? 'bg-slate-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
          >Semua ({data.items.length})</button>
          {jumlahProduksi > 0 && (
            <button
              type="button"
              onClick={() => setTipe(tipe === 'produksi' ? 'semua' : 'produksi')}
              aria-pressed={tipe === 'produksi'}
              title={tipe === 'produksi' ? 'Tampilkan semua tipe SKU' : 'Tampilkan hanya SKU produksi'}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${tipe === 'produksi' ? 'bg-violet-600 text-white' : 'bg-violet-100 text-violet-700 hover:bg-violet-200'}`}
            >🔧 {jumlahProduksi} SKU produksi</button>
          )}
          {jumlahProduksi > 0 && (
            <button
              type="button"
              onClick={() => setTipe(tipe === 'biasa' ? 'semua' : 'biasa')}
              aria-pressed={tipe === 'biasa'}
              title={tipe === 'biasa' ? 'Tampilkan semua tipe SKU' : 'Tampilkan hanya SKU non-produksi'}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${tipe === 'biasa' ? 'bg-slate-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
            >📦 SKU biasa</button>
          )}
          {totalMenipis > 0 && (
            <button
              type="button"
              onClick={() => setHanyaMenipis(!hanyaMenipis)}
              aria-pressed={hanyaMenipis}
              title="Tampilkan hanya SKU yang stoknya di bawah minimum"
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${hanyaMenipis ? 'bg-red-600 text-white' : 'bg-red-100 text-red-700 hover:bg-red-200'}`}
            >⚠ Menipis ({totalMenipis})</button>
          )}
        </div>
      </div>

      {/* Tabel — scrollbar juga tersedia di ATAS tabel */}
      <TabelScrollAtas label="Gulir horizontal tabel Laporan Stok" paddingY="mt-3">
        <table className="w-full table-fixed text-left text-xs" style={{ minWidth: '880px' }}>
          <thead className="sticky top-0 z-10">
            <tr className="bg-brand-50 text-[11px] uppercase text-brand-500">
              <th className="w-[130px] px-2 py-2 font-semibold">SKU</th>
              <th className="px-2 py-2 font-semibold">Produk</th>
              <th className="w-[110px] px-2 py-2 font-semibold">Kategori</th>
              <th className="w-[70px] px-2 py-2 text-right font-semibold">Stok</th>
              <th className="w-[120px] px-2 py-2 text-right font-semibold">Nilai (Rp)</th>
              <th className="w-[90px] px-2 py-2 text-right font-semibold">Selisih Opname</th>
              <th className="w-[120px] px-2 py-2 font-semibold">Proporsi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50 bg-white">
            {tampil.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-400">
                  {adaFilter ? 'Tidak ada SKU yang cocok dengan filter.' : 'Tidak ada produk ditemukan.'}
                </td>
              </tr>
            ) : (
              tampil.map((item, i) => {
                const barPct = Math.min((item.nilai / maxNilai) * 100, 100);
                const menipis = item.stok < (item.stokMinimum ?? 0);
                const selisih = item.selisihOpnameTerakhir ?? 0;
                return (
                  <tr key={item.sku || i} className={`transition hover:bg-brand-50/50 ${i % 2 === 0 ? 'bg-white' : 'bg-slate-50/30'}`}>
                    <td className="truncate px-2 py-1.5 font-mono text-[11px] font-semibold text-brand-700" title={item.sku}>{item.sku || '-'}</td>
                    <td className="px-2 py-1.5">
                      <div className="truncate font-medium text-slate-800" title={item.nama}>{item.nama}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1">
                        {item.skuProduksi && <BadgeProduksi hpp={item.hppProduksi} />}
                        {menipis && <span className="rounded-full bg-red-100 px-1.5 py-0.5 text-[9px] font-bold text-red-600" title={`Di bawah stok minimum (${item.stokMinimum})`}>⚠ Menipis</span>}
                      </div>
                    </td>
                    <td className="truncate px-2 py-1.5 text-[11px] text-slate-600" title={item.kategori}>{item.kategori}</td>
                    <td className={`px-2 py-1.5 text-right font-semibold ${menipis ? 'text-red-600' : 'text-slate-700'}`}>{item.stok}</td>
                    <td className="px-2 py-1.5 text-right font-semibold text-brand-700">Rp {item.nilai.toLocaleString('id-ID')}</td>
                    <td className="px-2 py-1.5 text-right text-xs">
                      {/* Selisih hasil opname terakhir: 0 = cocok / belum pernah opname. */}
                      {selisih === 0
                        ? <span className="text-slate-300">-</span>
                        : <span className={`font-bold ${selisih > 0 ? 'text-emerald-600' : 'text-red-600'}`}>{selisih > 0 ? '+' : '−'}{Math.abs(selisih)}</span>}
                    </td>
                    <td className="px-2 py-1.5">
                      <div className="flex items-center gap-1.5">
                        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full rounded-full bg-brand-400 transition-all" style={{ width: `${barPct}%` }} />
                        </div>
                        <span className="text-[10px] text-slate-400">{barPct.toFixed(0)}%</span>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </TabelScrollAtas>

      {filtered.length > tampil.length && (
        <p className="mt-2 text-xs text-slate-500">
          Menampilkan <strong>{tampil.length}</strong> dari <strong>{filtered.length}</strong> SKU.
          Persempit dengan pencarian/filter di atas, atau ganti urutan agar yang paling besar tampil lebih dulu.
        </p>
      )}
    </div>
  );
}
