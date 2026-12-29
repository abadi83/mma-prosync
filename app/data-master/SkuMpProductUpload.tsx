'use client';

import { useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { rupiah } from '@/app/lib/skuTokoListing';
import { cariBarisHeader, mapHeader } from '@/app/lib/skuMpProductImport';

interface Toko {
  id: string;
  nama: string;
  marketplace: string;
  persenFee?: number;
}

interface Hasil {
  tokoNama: string;
  marketplace: string;
  feePersen: number;
  totalBaris: number;
  dilewati: number;
  cocok: number;
  tidakCocok: number;
  tersimpan: number;
  gagal: number;
  dilewatiVarian: number;
  barisHeader?: number;
  viaInduk: number;
  rugi: Array<{ skuMp: string; namaMp: string; hargaReal: number; laba: number }>;
  tanpaHpp: number;
  tersimpanTidakCocok: number;
  ditandaiHilang: number;
  detailTidakCocok: Array<{ skuMp: string; namaMp: string; hargaReal: number }>;
  pesan: string[];
}

/**
 * Upload produk marketplace per toko.
 * File dibaca di browser (XLSX), server hanya menerima matriks teks.
 */
export function SkuMpProductUpload({ tokoList }: { tokoList: Toko[] }) {
  const [tokoMpId, setTokoMpId] = useState('');
  const [rows, setRows] = useState<string[][] | null>(null);
  const [fileName, setFileName] = useState('');
  const [loading, setLoading] = useState(false);
  const [hasil, setHasil] = useState<Hasil | null>(null);
  const [err, setErr] = useState('');
  const [infoFile, setInfoFile] = useState<string[]>([]);
  const [sedangBaca, setSedangBaca] = useState(false);
  const [jejak, setJejak] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement | null>(null);

  /**
   * Baca BANYAK file sekaligus (TikTok membagi data jadi beberapa file per batch).
   * Semua baris digabung; header hanya diambil dari file pertama.
   */
  const bacaBanyakFile = async (files: File[]) => {
    // Diagnostik: semua langkah dicatat agar terlihat bila berhenti di tengah.
    const jejak: string[] = [];
    setErr(''); setHasil(null); setRows(null); setInfoFile([]); setJejak([]);
    setFileName(files.map(f => f.name).join(', ').slice(0, 250));
    setSedangBaca(true);
    const semua: string[][] = [];
    const info: string[] = [];
    let headerDipakai = false;

    try {
      jejak.push(`Mulai: ${files.length} file diterima`);
      setJejak([...jejak]);

      for (const file of files) {
        const namaPendek = file.name.slice(-20);
        try {
          jejak.push(`${namaPendek}: ukuran ${Math.round(file.size / 1024)} KB`);
          setJejak([...jejak]);

          const buf = await file.arrayBuffer();
          jejak.push(`${namaPendek}: arrayBuffer ${buf.byteLength} byte`);
          setJejak([...jejak]);

          const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
          jejak.push(`${namaPendek}: sheet = ${wb.SheetNames.join('|') || '(kosong)'}`);
          setJejak([...jejak]);

          const sheet = wb.Sheets[wb.SheetNames[0]];
          if (!sheet) { info.push(`${file.name}: sheet kosong`); continue; }
          const raw = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1 });
          const matrix = raw.map(r => (Array.isArray(r) ? r : []).map(c => String(c ?? '')));
          const barisData = matrix.filter(r => r.some(c => String(c).trim() !== '')).length;

          // Deteksi file yang hanya berisi header (tanpa produk).
          const idxHeader = cariBarisHeader(matrix);
          let barisProduk = 0;
          if (idxHeader !== -1) {
            // Baris setelah header yang punya nilai di kolom SKU/harga = produk nyata.
            const map = mapHeader(matrix[idxHeader]) as { skuMp?: number };
            const kolSku = map.skuMp;
            for (let r = idxHeader + 1; r < matrix.length; r++) {
              const row = matrix[r] || [];
              const isiSku = kolSku !== undefined ? String(row[kolSku] ?? '').trim() : '';
              const adaIsi = row.some(c => String(c).trim() !== '');
              if (isiSku && adaIsi) barisProduk++;
            }
          }

          jejak.push(`${namaPendek}: ${matrix.length} baris mentah, ${barisData} berisi teks, ${barisProduk} baris produk`);
          setJejak([...jejak]);

          if (barisProduk === 0) {
            const ket = idxHeader === -1
              ? 'header (SKU+Harga) tidak ditemukan'
              : 'hanya berisi header/petunjuk, tanpa baris produk';
            info.push(`${file.name}: KOSONG — ${ket}`);
            continue;
          }

          if (!headerDipakai) {
            semua.push(...matrix);
            headerDipakai = true;
          } else {
            semua.push(...matrix.slice(1));
          }
          info.push(`${file.name}: ${barisProduk} produk`);
        } catch (e: any) {
          info.push(`${file.name}: GAGAL — ${e?.message || e}`);
          jejak.push(`${namaPendek}: ERROR ${e?.message || e}`);
          setJejak([...jejak]);
        }
      }

      setInfoFile(info);
      jejak.push(`Selesai: ${info.length} file diproses, ${Math.max(0, semua.length - 1)} baris terkumpul`);
      setJejak([...jejak]);

      if (semua.length < 2) {
        setErr(`Tidak ada baris data terbaca dari ${files.length} file. Lihat jejak di bawah.`);
        return;
      }
      setRows(semua);
    } catch (e: any) {
      setErr(`Gagal membaca file: ${e?.message || e}`);
      jejak.push(`FATAL: ${e?.message || e}`);
      setJejak([...jejak]);
    } finally {
      setSedangBaca(false);
    }
  };

  const kirim = async () => {
    if (!tokoMpId) { setErr('Pilih toko marketplace terlebih dahulu.'); return; }
    if (!rows) { setErr('Pilih file produk terlebih dahulu.'); return; }
    setLoading(true); setErr(''); setHasil(null);
    try {
      const res = await fetch('/api/sku-mp-product-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tokoMpId, rows, namaFile: fileName }),
      });
      const data = await res.json();
      if (!res.ok) { setErr(data?.error || 'Gagal mengimpor.'); return; }
      setHasil(data.hasil as Hasil);
      setRows(null); setFileName(''); setInfoFile([]);
    } catch {
      setErr('Gagal mengimpor. Coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  const tokoTerpilih = tokoList.find(t => t.id === tokoMpId);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-bold text-slate-800">📥 Upload Produk Marketplace</h3>
      <p className="mt-0.5 text-xs text-slate-500">
        Unggah daftar produk dari satu toko marketplace. SKU yang cocok akan tercatat tayang
        lengkap dengan harga real, fee toko, dan laba.
      </p>

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600">Toko Marketplace *</span>
          <select value={tokoMpId} onChange={e => { setTokoMpId(e.target.value); setHasil(null); }}
            className="rounded-xl border px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none">
            <option value="">— Pilih toko —</option>
            {tokoList.map(t => (
              <option key={t.id} value={t.id}>{t.marketplace} — {t.nama}{t.persenFee ? ` (fee ${t.persenFee}%)` : ''}</option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600">File Produk * <span className="font-normal text-[10px] text-slate-400">(bisa pilih banyak file sekaligus)</span></span>
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            multiple
            onChange={e => {
              const fs = Array.from(e.target.files || []);
              if (fs.length === 0) return;
              // JANGAN reset e.target.value di sini — browser perlu mempertahankan
              // nama file agar tidak tampil "No file chosen". Reset dilakukan lewat
              // ref setelah pemrosesan selesai.
              void bacaBanyakFile(fs);
            }}
            className="rounded-xl border px-2 py-1 text-xs file:mr-2 file:rounded-lg file:border-0 file:bg-brand-500 file:px-2 file:py-1 file:text-xs file:font-semibold file:text-white" />
        </label>
      </div>

      {sedangBaca && (
        <p className="mt-2 rounded-lg bg-sky-50 px-2 py-1.5 text-[11px] font-semibold text-sky-700">⏳ Membaca file…</p>
      )}

      {jejak.length > 0 && (
        <details open className="mt-2 rounded-lg border border-sky-200 bg-sky-50/50 px-2 py-1.5">
          <summary className="cursor-pointer text-[10px] font-bold text-sky-700">
            🔍 Jejak baca file ({jejak.length} langkah)
          </summary>
          <div className="mt-1 max-h-40 overflow-y-auto font-mono text-[9px] leading-relaxed text-slate-600">
            {jejak.map((j, i) => <p key={i}>{i + 1}. {j}</p>)}
          </div>
        </details>
      )}

      {infoFile.length > 0 && (
        <div className="mt-2 rounded-lg bg-slate-50 px-2 py-1.5">
          <p className="text-[11px] font-semibold text-slate-700">
            📄 {infoFile.length} file dibaca
            {tokoTerpilih ? ` → ${tokoTerpilih.marketplace} — ${tokoTerpilih.nama}` : ''}
          </p>
          <div className="mt-0.5 max-h-24 overflow-y-auto">
            {infoFile.map((s, i) => (
              <p key={i} className={`text-[10px] ${s.includes('GAGAL') ? 'text-red-500' : s.includes('kosong') ? 'text-amber-600' : 'text-slate-500'}`}>• {s}</p>
            ))}
          </div>
        </div>
      )}

      {fileName && rows && (
        <p className="mt-2 rounded-lg bg-brand-50 px-2 py-1.5 text-[11px] font-semibold text-brand-700">
          ✓ {rows.length - 1} baris data total siap diimpor
        </p>
      )}

      {err && <p className="mt-2 rounded-lg bg-red-50 px-2 py-1.5 text-[11px] text-red-600">{err}</p>}

      <div className="mt-3 flex items-center gap-2">
        <button type="button" onClick={() => void kirim()} disabled={loading || !rows || !tokoMpId}
          className="rounded-xl bg-brand-500 px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50">
          {loading ? '⏳ Mengimpor…' : '📥 Impor Sekarang'}
        </button>
        {rows && <button type="button" onClick={() => { setRows(null); setFileName(''); setInfoFile([]); }} className="text-xs text-slate-500 hover:text-slate-700">Batal</button>}
      </div>

      <p className="mt-2 text-[10px] leading-relaxed text-slate-400">
        Kolom yang dikenali: <code>SKU / Kode Produk</code>, <code>Nama Produk</code>,
        <code>Harga / Harga Jual</code>, <code>Stok</code>, <code>Status</code> (opsional).
        Nama kolom tidak harus persis — sistem mencari kemiripan.
      </p>

      {hasil && <HasilImport hasil={hasil} />}
    </div>
  );

/** Ringkasan hasil impor: jumlah cocok/tidak cocok + daftar SKU yang belum ada di master. */
function HasilImport({ hasil }: { hasil: Hasil }) {
  return (
    <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
      <p className="text-xs font-bold text-emerald-800">
        ✅ Impor selesai — {hasil.marketplace} / {hasil.tokoNama} (fee {hasil.feePersen}%)
      </p>
      <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] sm:grid-cols-4">
        <span className="text-slate-500">Total baris</span><span className="font-semibold">{hasil.totalBaris}</span>
        <span className="text-slate-500">Cocok</span><span className="font-semibold text-emerald-700">{hasil.cocok}</span>
        <span className="text-slate-500">Tersimpan</span><span className="font-semibold text-emerald-700">{hasil.tersimpan}</span>
        <span className="text-slate-500">Tidak cocok</span><span className="font-semibold text-amber-600">{hasil.tidakCocok}</span>
        <span className="text-slate-500">Dilewati</span><span className="font-semibold text-slate-600">{hasil.dilewati}</span>
        <span className="text-slate-500">Gagal</span>
        <span className={`font-semibold ${hasil.gagal ? 'text-red-600' : 'text-slate-600'}`}>{hasil.gagal}</span>
        {hasil.viaInduk > 0 && (
          <>
            <span className="text-slate-500">Via SKU Induk</span>
            <span className="font-semibold text-indigo-600">{hasil.viaInduk}</span>
          </>
        )}
        {hasil.dilewatiVarian > 0 && (
          <>
            <span className="text-slate-500">Varian dilewati</span>
            <span className="font-semibold text-amber-600">{hasil.dilewatiVarian}</span>
          </>
        )}
        {hasil.ditandaiHilang > 0 && (
          <>
            <span className="text-slate-500">Jadi tidak tayang</span>
            <span className="font-semibold text-slate-700">{hasil.ditandaiHilang}</span>
          </>
        )}
      </div>
      {hasil.barisHeader && (
        <p className="mt-1 text-[10px] text-slate-400">Header terdeteksi di baris {hasil.barisHeader}.</p>
      )}

      {hasil.rugi.length > 0 && (
        <div className="mt-2 rounded-lg border border-red-300 bg-red-50 p-2">
          <p className="text-[11px] font-bold text-red-700">
            ⚠️ {hasil.rugi.length} SKU RUGI di {hasil.marketplace} — harga tayang di bawah biaya
          </p>
          <div className="mt-1 max-h-32 overflow-y-auto rounded bg-white p-1.5">
            {hasil.rugi.map((d, i) => (
              <div key={i} className="flex items-center justify-between gap-2 border-b border-slate-100 py-0.5 text-[10px] last:border-0">
                <span className="font-mono text-slate-700">{d.skuMp}</span>
                <span className="flex-1 truncate text-slate-400">{d.namaMp || '-'}</span>
                <span className="text-slate-500">{rupiah(d.hargaReal)}</span>
                <span className="font-bold text-red-600">{rupiah(d.laba)}</span>
              </div>
            ))}
          </div>
          <p className="mt-1 text-[10px] text-red-600">Naikkan harga tayang atau periksa HPP SKU tersebut.</p>
        </div>
      )}

      {hasil.tanpaHpp > 0 && (
        <p className="mt-1 text-[10px] text-amber-600">
          ⚠️ {hasil.tanpaHpp} SKU belum punya HPP — laba tidak bisa dihitung.
        </p>
      )}

      {hasil.detailTidakCocok.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer text-[11px] font-semibold text-amber-700">
            {hasil.tidakCocok} SKU tidak ditemukan di Master Data — lihat daftar
          </summary>
          <div className="mt-1 max-h-40 overflow-y-auto rounded-lg bg-white p-2">
            {hasil.detailTidakCocok.map((d, i) => (
              <div key={i} className="flex items-center justify-between gap-2 border-b border-slate-100 py-0.5 text-[10px] last:border-0">
                <span className="font-mono text-slate-700">{d.skuMp}</span>
                <span className="flex-1 truncate text-slate-400">{d.namaMp || '-'}</span>
                <span className="text-slate-500">{rupiah(d.hargaReal)}</span>
              </div>
            ))}
          </div>
          <p className="mt-1 text-[10px] text-slate-400">Tambahkan SKU tersebut ke Master Data, lalu unggah ulang.</p>
          {hasil.tersimpanTidakCocok > 0 && (
            <p className="mt-1 text-[10px] font-semibold text-amber-700">
              ✓ {hasil.tersimpanTidakCocok} SKU tersimpan di daftar "Belum terdaftar" (lihat di tab SKU).
            </p>
          )}
        </details>
      )}

      {hasil.pesan.length > 0 && (
        <p className="mt-1 text-[10px] text-red-600">{hasil.pesan.slice(0, 3).join(' • ')}</p>
      )}
    </div>
  );
}

}
