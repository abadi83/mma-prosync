'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { rupiah } from '@/app/lib/skuTokoListing';
import { hitungHppVarian, rekomendasiHargaVarian, formatSelisih } from '@/app/lib/skuVarian';
import { PilihBahanMaster } from './PilihBahanMaster';

type Tipe = 'sku' | 'bahan_manual' | 'jasa' | 'packaging';

interface Baris {
  key: string;
  tipe: Tipe;
  komponenSkuId: string;
  komponenNama: string;
  namaBebas: string;
  qty: string;
  hargaSatuan: string;
}

interface SkuMaster { id: string; sku: string; nama: string; hargaBaru: number }
interface Toko {
  id: string; nama: string; marketplace: string;
  persenFee?: number; feeLain?: number; feeNominal?: number;
  targetMargin?: number; pajakPersen?: number; operasionalPersen?: number;
}

const buatBaris = (tipe: Tipe = 'sku'): Baris => ({
  key: `r-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  tipe, komponenSkuId: '', komponenNama: '', namaBebas: '', qty: '1', hargaSatuan: '',
});

/** Komponen packaging preset (kardus/lakban/bubble wrap). */
const PACKAGING_PRESET = ['Kardus', 'Lakban', 'Bubble Wrap'];

/**
 * Hook state & logika editor SKU Varian (dipisah dari JSX agar ringkas).
 */
export function useVarianEditor(editId: string | null | undefined, tokoList: Toko[]) {
  const [sku, setSku] = useState('');
  const [nama, setNama] = useState('');
  const [skuList, setSkuList] = useState<SkuMaster[]>([]);
  const [baris, setBaris] = useState<Baris[]>([]);
  const [hargaJualLama, setHargaJualLama] = useState('');
  const [hargaJualBaru, setHargaJualBaru] = useState('');
  /** Harga Modal (harga_beli_baru) SKU saat ini — ditampilkan sebagai pembanding. */
  const [hargaModalLama, setHargaModalLama] = useState('');
  const [terapkan, setTerapkan] = useState(false);
  /** Terapkan HPP presisi sebagai Harga Modal baru (default aktif). */
  const [terapkanHpp, setTerapkanHpp] = useState(true);
  /** Auto-tayang ke semua toko MP dengan harga rekomendasi (default aktif). */
  const [autoTayang, setAutoTayang] = useState(true);
  const [err, setErr] = useState('');
  const [proses, setProses] = useState(false);
  const [hasil, setHasil] = useState<any>(null);

  // Muat daftar SKU master untuk dipilih sebagai komponen penyusun.
  useEffect(() => {
    fetch('/api/sku-master')
      .then(r => (r.ok ? r.json() : []))
      .then(d => setSkuList(Array.isArray(d) ? d : []))
      .catch(() => setSkuList([]));
  }, []);

  // Mode ubah: muat komponen + identitas + harga lama/baru.
  useEffect(() => {
    if (!editId) return;
    fetch(`/api/sku-varian?skuVarianId=${encodeURIComponent(editId)}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (!d) return;
        const komp = Array.isArray(d.komponen) ? d.komponen : [];
        if (komp.length > 0) {
          setBaris(komp.map((k: any) => ({
            key: `e-${k.id}`,
            tipe: (['sku', 'bahan_manual', 'jasa', 'packaging'].includes(k.tipe) ? k.tipe : 'bahan_manual') as Tipe,
            komponenSkuId: k.komponenSkuId || '',
            komponenNama: k.komponenNama || '',
            namaBebas: k.namaBebas || '',
            qty: String(k.qty ?? 1),
            hargaSatuan: String(k.hargaSatuan ?? ''),
          })));
        }
      })
      .catch(() => {});
    fetch(`/api/sku-master?cek=${encodeURIComponent(editId)}`)
      .then(async r => ({ ok: r.ok, data: await r.json().catch(() => null) }))
      .then(({ ok, data }) => {
        if (!ok || !data || data.error) return;
        setSku(data.sku || '');
        setNama(data.nama || '');
        setHargaJualLama(Number(data.hargaJualLama) > 0 ? String(data.hargaJualLama) : (Number(data.hargaJual) > 0 ? String(data.hargaJual) : ''));
        setHargaJualBaru(Number(data.hargaJualBaru) > 0 ? String(data.hargaJualBaru) : '');
        setHargaModalLama(Number(data.hargaBaru) > 0 ? String(data.hargaBaru) : '');
      })
      .catch(() => {});
  }, [editId]);

  const ubah = (key: string, patch: Partial<Baris>) =>
    setBaris(prev => prev.map(b => (b.key === key ? { ...b, ...patch } : b)));
  const tambah = (tipe: Tipe) => setBaris(prev => [...prev, buatBaris(tipe)]);
  const hapus = (key: string) => setBaris(prev => prev.filter(b => b.key !== key));

  const komponenHitung = useMemo(() => baris
    .filter(b => Number(b.hargaSatuan) > 0)
    .map(b => ({
      tipe: b.tipe,
      komponenSkuId: b.tipe === 'sku' ? b.komponenSkuId || undefined : undefined,
      nama: b.tipe === 'sku' ? b.komponenNama : b.namaBebas,
      qty: b.tipe === 'jasa' ? 1 : Number(b.qty) || 0,
      hargaSatuan: Number(b.hargaSatuan) || 0,
    })), [baris]);

  const hit = useMemo(() => hitungHppVarian(komponenHitung), [komponenHitung]);

  // Rekomendasi utama diambil dari server (membaca marketplace_toko dari DB),
  // sehingga selalu muncul walau `tokoList` prop belum termuat.
  const [rekomendasiServer, setRekomendasiServer] = useState<any[] | null>(null);
  useEffect(() => {
    if (!editId || hit.totalHpp <= 0) { setRekomendasiServer([]); return; }
    let batal = false;
    fetch(`/api/sku-varian?skuVarianId=${encodeURIComponent(editId)}&rekomendasi=1&hpp=${hit.totalHpp}`)
      .then(r => (r.ok ? r.json() : null))
      .then((d: any) => {
        if (batal) return;
        const list = Array.isArray(d?.toko) ? d.toko : (Array.isArray(d) ? d : []);
        setRekomendasiServer(list);
      })
      .catch(() => { if (!batal) setRekomendasiServer(null); });
    return () => { batal = true; };
  }, [editId, hit.totalHpp]);

  // Fallback client-side bila server belum balas.
  const rekomendasiLokal = useMemo(() => {
    const lama = Number(hargaJualLama) || 0;
    return tokoList.map<{ toko: Toko; [k: string]: any }>(t => {
      const r: any = rekomendasiHargaVarian(hit.totalHpp, {
        feePersen: t.persenFee || 0, feeLain: t.feeLain || 0, feeNominal: t.feeNominal || 0,
        pajakPersen: t.pajakPersen || 0, operasionalPersen: t.operasionalPersen || 0,
        targetMargin: t.targetMargin || 0,
      }, lama);
      return { toko: t, ...r };
    });
  }, [tokoList, hit.totalHpp, hargaJualLama]);

  const rekomendasi = rekomendasiServer !== null && rekomendasiServer.length > 0
    ? rekomendasiServer.map((r: any) => ({ toko: tokoList.find(t => t.id === r.tokoId), ...r }))
    : rekomendasiLokal;

  const simpan = useCallback(async () => {
    setErr('');
    if (!editId) { setErr('Pilih SKU existing terlebih dahulu.'); return; }
    if (hit.totalHpp <= 0) { setErr('Isi minimal satu komponen dengan harga.'); return; }
    setProses(true);
    try {
      const res = await fetch('/api/sku-varian', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          skuVarianId: editId,
          komponen: baris
            .filter(b => Number(b.hargaSatuan) > 0)
            .map(b => ({
              tipe: b.tipe,
              komponenSkuId: b.tipe === 'sku' ? b.komponenSkuId : null,
              namaBebas: b.tipe === 'sku' ? '' : b.namaBebas,
              qty: b.tipe === 'jasa' ? 1 : Number(b.qty) || 0,
              hargaSatuan: Number(b.hargaSatuan) || 0,
            })),
          hargaJualBaru: Number(hargaJualBaru) > 0 ? Number(hargaJualBaru) : undefined,
          terapkanHargaJual: terapkan,
          hppVarian: hit.totalHpp,
          terapkanHpp,
          autoTayang,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(data?.error || 'Gagal menyimpan SKU Varian.'); return; }
      setHasil({ totalHpp: data?.totalHpp ?? hit.totalHpp, rekomendasi: data?.rekomendasi, hargaBeli: data?.simpan?.hargaBeli });
    } catch {
      setErr('Gagal menyimpan. Coba lagi.');
    } finally {
      setProses(false);
    }
  }, [editId, hit.totalHpp, baris, hargaJualBaru, terapkan, terapkanHpp, autoTayang]);

  return {
    sku, nama, baris, hit, rekomendasi, hargaJualLama, hargaJualBaru, hargaModalLama, terapkan, terapkanHpp, autoTayang,
    err, proses, hasil, skuList, editId,
    setHargaJualLama, setHargaJualBaru, setTerapkan, setTerapkanHpp, setAutoTayang, setHasil, ubah, tambah, hapus, simpan,
  };
}


/* ── Label tipe per baris komponen ── */
const TIPE_LABEL: Record<Tipe, { teks: string; kelas: string }> = {
  sku: { teks: '🔗 SKU', kelas: 'bg-teal-100 text-teal-700' },
  bahan_manual: { teks: '📝 MANUAL', kelas: 'bg-slate-100 text-slate-600' },
  jasa: { teks: '🔨 JASA', kelas: 'bg-amber-100 text-amber-700' },
  packaging: { teks: '📦 PACKING', kelas: 'bg-sky-100 text-sky-700' },
};

/**
 * Editor SKU Varian: pilih SKU existing (share/'+'), susun komponen penyusun,
 * packaging, jasa, lalu hitung ulang HPP presisi + rekomendasi harga per toko
 * dan PERBANDINGAN harga jual lama vs baru.
 */
export function SkuVarianForm({ tokoList, editId, onSelesai, onBatal }: {
  tokoList: Toko[];
  editId?: string | null;
  onSelesai: () => void;
  onBatal: () => void;
}) {
  const e = useVarianEditor(editId, tokoList);

  if (e.hasil) {
    const rek = Array.isArray(e.hasil.rekomendasi?.toko) ? e.hasil.rekomendasi.toko : [];
    return (
      <div className="rounded-2xl border border-teal-200 bg-teal-50 p-5">
        <p className="text-lg font-bold text-teal-800">✅ SKU Varian Tersimpan</p>
        <p className="mt-1 text-sm text-teal-700">
          <strong>{e.nama}</strong> ({e.sku}) — HPP presisi {rupiah(e.hasil.totalHpp)}
        </p>
        {e.hasil.hargaBeli > 0 && (
          <p className="mt-1 text-sm text-teal-700">
            💾 Harga Modal (harga beli) kini <strong>{rupiah(e.hasil.hargaBeli)}</strong>
          </p>
        )}
        <div className="mt-3 space-y-1 rounded-xl bg-white p-3 text-xs">
          <p className="font-semibold text-slate-700">Rekomendasi harga jual (lama → baru):</p>
          {rek.length === 0 && (
            <p className="text-[11px] text-slate-400">Belum ada toko marketplace dengan target margin.</p>
          )}
          {rek.map((r: any) => (
            <div key={r.tokoId} className="flex flex-wrap items-center gap-2 border-b border-slate-100 py-1 last:border-0">
              <span className="font-semibold text-slate-700">{r.marketplace} — {r.tokoNama}</span>
              <span className="text-slate-400">{r.hargaLama ? rupiah(r.hargaLama) : '-'} →</span>
              <span className="font-semibold text-brand-700">{r.hargaJual !== null ? rupiah(r.hargaJual) : '-'}</span>
              {r.selisihRp !== null && r.selisihRp !== undefined && (
                <span className={r.arah === 'naik' ? 'text-emerald-600' : r.arah === 'turun' ? 'text-rose-600' : 'text-slate-500'}>
                  {formatSelisih(r.selisihRp, r.selisihPersen).text}
                </span>
              )}
              {r.marginBersihBaru !== null && r.marginBersihBaru !== undefined && (
                <span className="text-emerald-600">laba {Number(r.marginBersihBaru).toFixed(1)}%</span>
              )}
            </div>
          ))}
        </div>
        <div className="mt-4 flex gap-2">
          <button onClick={onSelesai} className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700">Selesai</button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-800">🔗 SKU Varian</h2>
          <p className="text-xs text-slate-500">Hitung ulang HPP presisi dari SKU komponen + packaging + jasa, lalu bandingkan harga lama vs baru.</p>
        </div>
        <button onClick={onBatal} className="rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-600">← Kembali</button>
      </div>

      {e.err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600" role="alert">{e.err}</p>}

      {/* Identitas (read-only — SKU existing) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3">
        <p className="text-xs font-bold text-slate-700">📋 SKU yang Diedit</p>
        <div className="mt-1 grid gap-1 text-sm sm:grid-cols-2">
          <div><span className="text-[11px] text-slate-500">SKU: </span><span className="font-mono font-semibold text-brand-700">{e.sku || '-'}</span></div>
          <div><span className="text-[11px] text-slate-500">Nama: </span><span className="font-semibold text-slate-800">{e.nama || '-'}</span></div>
          <div><span className="text-[11px] text-slate-500">Harga Modal sekarang: </span><span className="font-semibold text-slate-800">{e.hargaModalLama ? rupiah(Number(e.hargaModalLama)) : '⚠ Belum ada'}</span></div>
        </div>
        <label className="mt-2 flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-slate-600">Harga Jual Lama (Rp) — acuan perbandingan</span>
          <input type="number" value={e.hargaJualLama} onChange={ev => e.setHargaJualLama(ev.target.value)}
            placeholder="Harga jual SKU saat ini"
            className="rounded-xl border border-slate-200 px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none" />
        </label>
      </div>
      {/* Komponen penyusun, packaging, jasa */}
      <div className="rounded-2xl border border-teal-200 bg-teal-50/40 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold text-teal-800">🧱 SKU Komponen & Biaya</p>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => e.tambah('sku')} className="rounded-lg bg-teal-600 px-2 py-1 text-[10px] font-bold text-white">+ SKU Komponen</button>
            <button type="button" onClick={() => e.tambah('packaging')} className="rounded-lg bg-sky-600 px-2 py-1 text-[10px] font-bold text-white">+ Packaging</button>
            <button type="button" onClick={() => e.tambah('bahan_manual')} className="rounded-lg bg-slate-600 px-2 py-1 text-[10px] font-bold text-white">+ Bahan Manual</button>
            <button type="button" onClick={() => e.tambah('jasa')} className="rounded-lg bg-amber-600 px-2 py-1 text-[10px] font-bold text-white">+ Biaya Jasa</button>
          </div>
        </div>

        <div className="mt-2 space-y-1.5">
          {e.baris.length === 0 && (
            <p className="rounded-lg bg-white px-2 py-2 text-[11px] text-slate-400">Belum ada komponen. Klik tombol di atas untuk menambah.</p>
          )}
          {e.baris.map((b, idx) => (
            <div key={b.key} className="rounded-lg border border-teal-200 bg-white p-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${TIPE_LABEL[b.tipe].kelas}`}>{TIPE_LABEL[b.tipe].teks}</span>
                <span className="text-[10px] text-slate-400">#{idx + 1}</span>
                <button type="button" onClick={() => e.hapus(b.key)} className="ml-auto rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-600">✕</button>
              </div>
              <div className="mt-1.5 grid gap-1.5 sm:grid-cols-12">
                <div className="sm:col-span-6">
                  {b.tipe === 'sku' ? (
                    <PilihBahanMaster
                      opsi={e.skuList.filter(item => item.id !== editId)}
                      value={b.komponenSkuId}
                      label={b.komponenSkuId
                        ? [e.skuList.find(x => x.id === b.komponenSkuId)?.sku, b.komponenNama].filter(Boolean).join(' · ')
                        : ''}
                      onPilih={(id, item) =>
                        e.ubah(b.key, {
                          komponenSkuId: id,
                          komponenNama: item ? item.nama : '',
                          hargaSatuan: item ? String(item.hargaBaru || '') : b.hargaSatuan,
                        })
                      }
                    />
                  ) : (
                    <input value={b.namaBebas} onChange={ev => e.ubah(b.key, { namaBebas: ev.target.value })}
                      placeholder={b.tipe === 'jasa' ? 'cth: Biaya Rakit' : b.tipe === 'packaging' ? 'cth: Kardus / Lakban / Bubble Wrap' : 'cth: Bahan lain'}
                      className="w-full rounded-lg border px-2 py-1 text-[11px]" />
                  )}
                  {b.tipe === 'packaging' && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {PACKAGING_PRESET.map(p => (
                        <button key={p} type="button" onClick={() => e.ubah(b.key, { namaBebas: p })}
                          className="rounded bg-sky-50 px-1.5 py-0.5 text-[9px] font-semibold text-sky-700">{p}</button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="sm:col-span-2">
                  <input type="number" value={b.qty} onChange={ev => e.ubah(b.key, { qty: ev.target.value })}
                    placeholder="Qty" disabled={b.tipe === 'jasa'}
                    className="w-full rounded-lg border px-2 py-1 text-[11px] disabled:bg-slate-100" />
                </div>
                <div className="sm:col-span-3">
                  <input type="number" value={b.hargaSatuan} onChange={ev => e.ubah(b.key, { hargaSatuan: ev.target.value })}
                    placeholder={b.tipe === 'jasa' ? 'Biaya (Rp)' : 'Harga/pcs'}
                    className="w-full rounded-lg border px-2 py-1 text-[11px]" />
                </div>
                <div className="flex items-center justify-end text-[11px] font-semibold text-slate-700 sm:col-span-1">
                  {rupiah((Number(b.qty) || 1) * (Number(b.hargaSatuan) || 0))}
                </div>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-1.5 text-[10px] text-teal-600">🔗 SKU Komponen: HPP mengikuti harga beli terbaru SKU tersebut.</p>
      </div>
      {/* Total HPP */}
      <div className="rounded-2xl border-2 border-teal-300 bg-teal-50 p-3">
        <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
          <div><span className="text-slate-500">SKU ({e.hit.jumlahSku})</span><p className="font-semibold text-slate-800">{rupiah(e.hit.subtotalSku)}</p></div>
          <div><span className="text-slate-500">Packaging ({e.hit.jumlahPackaging})</span><p className="font-semibold text-slate-800">{rupiah(e.hit.subtotalPackaging)}</p></div>
          <div><span className="text-slate-500">Manual ({e.hit.jumlahManual})</span><p className="font-semibold text-slate-800">{rupiah(e.hit.subtotalManual)}</p></div>
          <div><span className="text-slate-500">Jasa ({e.hit.jumlahJasa})</span><p className="font-semibold text-slate-800">{rupiah(e.hit.subtotalJasa)}</p></div>
        </div>
        <div className="mt-2 flex items-center justify-between border-t border-teal-200 pt-2">
          <span className="text-sm font-bold text-teal-800">TOTAL HPP</span>
          <span className="text-lg font-bold text-teal-700">{rupiah(e.hit.totalHpp)}</span>
        </div>
        {e.hit.alasan.length > 0 && <p className="mt-1 text-[10px] text-amber-600">{e.hit.alasan.slice(0, 2).join(' • ')}</p>}
      </div>
      {/* Rekomendasi & perbandingan */}
      {e.hit.totalHpp > 0 && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3">
          <p className="text-xs font-bold text-emerald-800">💰 Rekomendasi Harga & Perbandingan (Lama → Baru)</p>
          <div className="mt-2 space-y-1">
            {e.rekomendasi.map(r => (
              <div key={r.toko.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-white px-2 py-1.5 text-[11px]">
                <span className="font-semibold text-slate-700">{r.toko.marketplace} — {r.toko.nama}</span>
                <span className="text-[10px] text-slate-400">fee {r.toko.persenFee || 0}% · margin {r.toko.targetMargin || 0}%</span>
                <span className="ml-auto text-slate-400">{r.hargaLama ? rupiah(r.hargaLama) : '-'} →</span>
                <span className="font-bold text-emerald-700">{r.hargaJual !== null ? rupiah(r.hargaJual) : '-'}</span>
                {r.selisihRp !== null && (
                  <span className={`text-[10px] font-semibold ${r.arah === 'naik' ? 'text-emerald-600' : r.arah === 'turun' ? 'text-rose-600' : 'text-slate-500'}`}>
                    {formatSelisih(r.selisihRp, r.selisihPersen).text}
                  </span>
                )}
                {r.marginBersihBaru !== null && <span className="text-[10px] text-slate-500">laba {r.marginBersihBaru.toFixed(1)}%</span>}
                <button type="button" onClick={() => e.setHargaJualBaru(String(r.hargaJual || ''))}
                  className="rounded bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold text-white">Pakai</button>
              </div>
            ))}
          </div>
          <label className="mt-2 flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-slate-600">Harga Jual Baru (Rp)</span>
            <input type="number" value={e.hargaJualBaru} onChange={ev => e.setHargaJualBaru(ev.target.value)}
              placeholder="Pilih dari rekomendasi atau ketik sendiri"
              className="rounded-xl border px-2 py-1.5 text-sm" />
          </label>
          <label className="mt-2 flex items-start gap-2 rounded-xl bg-teal-50 p-2 text-[11px] text-teal-800">
            <input type="checkbox" checked={e.terapkanHpp} onChange={ev => e.setTerapkanHpp(ev.target.checked)} />
            <span><strong>Terapkan HPP presisi sebagai Harga Modal baru</strong> ({rupiah(e.hit.totalHpp)}). HPP dari komponen + packaging + jasa akan disimpan sebagai Harga Modal (harga beli) SKU ini, menggantikan Harga Modal lama ({e.hargaModalLama ? rupiah(Number(e.hargaModalLama)) : 'belum ada'}).</span>
          </label>
          <label className="mt-2 flex items-start gap-2 rounded-xl bg-amber-50 p-2 text-[11px] text-amber-800">
            <input type="checkbox" checked={e.terapkan} onChange={ev => e.setTerapkan(ev.target.checked)} />
            <span>Terapkan harga jual baru ke SKU ini (harga_jual master). Bila tidak dicentang, hanya tersimpan sebagai rekomendasi.</span>
          </label>
          <label className="mt-2 flex items-start gap-2 rounded-xl bg-orange-50 p-2 text-[11px] text-orange-800">
            <input type="checkbox" checked={e.autoTayang} onChange={ev => e.setAutoTayang(ev.target.checked)} />
            <span><strong>Auto-tayang ke semua toko MP</strong> — isi otomatis harga rekomendasi sesuai setelan tiap toko (fee, pajak, target margin). Bila "Harga Jual Baru" diisi, harga itu dipakai seragam.</span>
          </label>
        </div>
      )}

      <div className="flex justify-end gap-2">
        <button onClick={onBatal} className="rounded-xl bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-600">Batal</button>
        <button onClick={() => void e.simpan()} disabled={e.proses}
          className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50">
          {e.proses ? '⏳ Menyimpan…' : '💾 Simpan SKU Varian'}
        </button>
      </div>
    </div>
  );
}



