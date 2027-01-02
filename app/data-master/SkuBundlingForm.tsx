'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { rupiah } from '@/app/lib/skuTokoListing';
import { susunSkuBundling, hitungHppBundling, rekomendasiSemuaTokoVarian } from '@/app/lib/skuBundling';
import { formatSelisih } from '@/app/lib/skuVarian';
import { PilihBahanMaster } from './PilihBahanMaster';

interface Baris {
  key: string;
  komponenSkuId: string;
  komponenNama: string;
  qty: string;
  hargaSatuan: string;
}
interface SkuMaster { id: string; sku: string; nama: string; hargaBaru: number }
interface Toko {
  id: string; nama: string; marketplace: string;
  persenFee?: number; feeLain?: number; feeNominal?: number;
  targetMargin?: number; pajakPersen?: number; operasionalPersen?: number;
}

const buatBaris = (): Baris => ({
  key: `r-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  komponenSkuId: '', komponenNama: '', qty: '1', hargaSatuan: '',
});

function useBundlingEditor(tokoList: Toko[]) {
  const [nama, setNama] = useState('');
  const [skuList, setSkuList] = useState<SkuMaster[]>([]);
  const [baris, setBaris] = useState<Baris[]>([buatBaris(), buatBaris()]);
  const [hargaJualBaru, setHargaJualBaru] = useState('');
  const [autoTayang, setAutoTayang] = useState(true);
  const [err, setErr] = useState('');
  const [proses, setProses] = useState(false);
  const [hasil, setHasil] = useState<any>(null);

  useEffect(() => {
    fetch('/api/sku-master')
      .then(r => (r.ok ? r.json() : []))
      .then(d => setSkuList(Array.isArray(d) ? d : []))
      .catch(() => setSkuList([]));
  }, []);

  const ubah = (key: string, patch: Partial<Baris>) =>
    setBaris(prev => prev.map(b => (b.key === key ? { ...b, ...patch } : b)));
  const tambah = () => setBaris(prev => [...prev, buatBaris()]);
  const hapus = (key: string) => setBaris(prev => prev.filter(b => b.key !== key));

  // Kode otomatis dari komponen terpilih.
  const kodeSku = useMemo(() => {
    const kode = baris
      .filter(b => b.komponenSkuId)
      .map(b => skuList.find(x => x.id === b.komponenSkuId)?.sku || '')
      .filter(Boolean);
    return susunSkuBundling(kode);
  }, [baris, skuList]);

  const komponenHitung = useMemo(() => baris
    .filter(b => b.komponenSkuId && Number(b.hargaSatuan) > 0)
    .map(b => ({
      tipe: 'sku' as const,
      komponenSkuId: b.komponenSkuId,
      nama: b.komponenNama,
      qty: Number(b.qty) || 0,
      hargaSatuan: Number(b.hargaSatuan) || 0,
    })), [baris]);

  const hit: any = useMemo(() => hitungHppBundling(komponenHitung), [komponenHitung]);

  // Rekomendasi UTAMA diambil dari server (membaca marketplace_toko langsung dari DB),
  // sehingga selalu muncul walau `tokoList` prop belum termuat.
  const [rekomendasiServer, setRekomendasiServer] = useState<any[] | null>(null);
  useEffect(() => {
    if (hit.totalHpp <= 0) { setRekomendasiServer([]); return; }
    let batal = false;
    fetch(`/api/sku-bundling?rekomendasi=${hit.totalHpp}&lama=0`)
      .then(r => (r.ok ? r.json() : []))
      .then((d: any) => { if (!batal) setRekomendasiServer(Array.isArray(d) ? d : []); })
      .catch(() => { if (!batal) setRekomendasiServer(null); });
    return () => { batal = true; };
  }, [hit.totalHpp]);

  // Fallback client-side bila server belum balas (tokoList prop tersedia).
  const rekomendasiLokal = useMemo(() => {
    return (rekomendasiSemuaTokoVarian(hit.totalHpp, tokoList, 0) as Array<Record<string, any>>)
      .map((r): any => ({ toko: tokoList.find(t => t.id === r.tokoId), ...r }));
  }, [tokoList, hit.totalHpp]);

  // Pakai hasil server bila sudah ada; selain itu fallback lokal.
  const rekomendasi = rekomendasiServer !== null && rekomendasiServer.length > 0
    ? rekomendasiServer.map((r: any) => ({ toko: tokoList.find(t => t.id === r.tokoId), ...r }))
    : rekomendasiLokal;

  const simpan = useCallback(async () => {
    setErr('');
    if (!nama.trim()) { setErr('Nama produk bundling wajib diisi.'); return; }
    const komponenValid = baris.filter(b => b.komponenSkuId);
    if (komponenValid.length < 2) { setErr('Pilih minimal 2 SKU komponen.'); return; }
    if (hit.totalHpp <= 0) { setErr('Isi HPP komponen (pilih SKU yang punya Harga Modal).'); return; }
    setProses(true);
    try {
      const res = await fetch('/api/sku-bundling', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nama: nama.trim(),
          komponen: komponenValid.map(b => ({ komponenSkuId: b.komponenSkuId, qty: Number(b.qty) || 1 })),
          hargaJualBaru: Number(hargaJualBaru) > 0 ? Number(hargaJualBaru) : undefined,
          autoTayang,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(data?.error || 'Gagal membuat SKU Bundling.'); return; }
      setHasil(data);
      // Trigger Task Harga agar user diingatkan upload SKU baru ke MP.
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sku-saved', { detail: { sku: data.sku, oldHargaJual: 0, newHargaJual: data.hargaJualBaru || 0 } }));
      }
    } catch {
      setErr('Gagal menyimpan. Coba lagi.');
    } finally {
      setProses(false);
    }
  }, [nama, baris, hit.totalHpp, hargaJualBaru, autoTayang]);

  return {
    nama, setNama, baris, hit, kodeSku, rekomendasi, hargaJualBaru, setHargaJualBaru,
    autoTayang, setAutoTayang, skuList, err, proses, hasil, ubah, tambah, hapus, simpan, setHasil,
  };
}

/**
 * Form pembuat SKU Bundling: nama produk + pilih SKU komponen + kode otomatis
 * + rekomendasi harga per toko + centang "sudah tayang". Save membuat SKU baru.
 */
export function SkuBundlingForm({ tokoList, onSelesai, onBatal }: {
  tokoList: Toko[];
  onSelesai: () => void;
  onBatal: () => void;
}) {
  const e = useBundlingEditor(tokoList);

  if (e.hasil) {
    const rek = Array.isArray(e.hasil.rekomendasi) ? e.hasil.rekomendasi : [];
    return (
      <div className="rounded-2xl border border-orange-200 bg-orange-50 p-5">
        <p className="text-lg font-bold text-orange-800">✅ SKU Bundling Dibuat</p>
        <p className="mt-1 text-sm text-orange-700">
          <strong>{e.hasil.nama}</strong> (<span className="font-mono">{e.hasil.sku}</span>) — HPP {rupiah(e.hasil.totalHpp)}
        </p>
        <div className="mt-3 space-y-1 rounded-xl bg-white p-3 text-xs">
          <p className="font-semibold text-slate-700">Komponen penyusun:</p>
          {(e.hasil.komponen || []).map((k: any) => (
            <div key={k.komponenSkuId} className="flex items-center gap-2 border-b border-slate-100 py-1 last:border-0">
              <span className="font-mono text-[10px] font-semibold text-orange-700">{k.sku}</span>
              <span className="min-w-0 flex-1 truncate text-slate-600">{k.nama}</span>
              <span className="text-[10px] text-slate-500">{k.qty} × {rupiah(k.hargaSatuan)}</span>
              <span className="font-semibold text-slate-800">{rupiah(k.subtotal)}</span>
            </div>
          ))}
          <p className="pt-1 font-semibold text-slate-700">Rekomendasi harga per toko (otomatis terisi):</p>
          {rek.length === 0 && <p className="text-[11px] text-slate-400">Belum ada toko marketplace dengan target margin.</p>}
          {rek.map((r: any) => (
            <div key={r.tokoId} className="flex flex-wrap items-center gap-2 border-b border-slate-100 py-1 last:border-0">
              <span className="font-semibold text-slate-700">{r.marketplace} — {r.tokoNama}</span>
              <span className="ml-auto font-bold text-orange-700">{r.hargaJual !== null ? rupiah(r.hargaJual) : '-'}</span>
              {r.marginBersihBaru !== null && <span className="text-emerald-600">laba {Number(r.marginBersihBaru).toFixed(1)}%</span>}
            </div>
          ))}
          {e.hasil.ditayangkan > 0 && (
            <p className="pt-1 text-[10px] font-semibold text-emerald-700">✅ Otomatis ditayangkan ke {e.hasil.ditayangkan} toko MP dengan harga rekomendasi.</p>
          )}
          <p className="pt-1 text-[10px] text-slate-400">💡 Task upload ke MP sudah dibuat — cek tab 💲 Task Harga.</p>
        </div>
        <div className="mt-4 flex gap-2">
          <button onClick={onSelesai} className="rounded-xl bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700">Selesai</button>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-800">🎁 Buat SKU Bundling</h2>
          <p className="text-xs text-slate-500">Gabungkan beberapa SKU komponen menjadi SKU baru, hitung HPP, lalu dapatkan rekomendasi harga per toko.</p>
        </div>
        <button onClick={onBatal} className="rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-600">← Kembali</button>
      </div>

      {e.err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600" role="alert">{e.err}</p>}

      <div className="rounded-2xl border border-slate-200 bg-white p-3">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-bold text-slate-700">📋 Nama Produk *</span>
          <input value={e.nama} onChange={ev => e.setNama(ev.target.value)} placeholder="cth: PAKET Hemat Tukang Bangunan"
            className="rounded-xl border border-slate-200 px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none" />
        </label>
        <div className="mt-2 flex items-center gap-2 rounded-lg bg-orange-50 px-2 py-1.5">
          <span className="text-[11px] text-slate-500">Kode SKU (otomatis):</span>
          <span className="font-mono text-sm font-bold text-orange-700">{e.kodeSku || 'BNDL-… (pilih komponen)'}</span>
        </div>
      </div>

      <div className="rounded-2xl border border-orange-200 bg-orange-50/40 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold text-orange-800">🧱 SKU Komponen</p>
          <button type="button" onClick={e.tambah} className="rounded-lg bg-orange-600 px-2 py-1 text-[10px] font-bold text-white">+ Tambah Komponen</button>
        </div>
        <div className="mt-2 space-y-1.5">
          {e.baris.map((b, idx) => (
            <div key={b.key} className="rounded-lg border border-orange-200 bg-white p-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-orange-100 px-1.5 py-0.5 text-[9px] font-bold text-orange-700">SKU KOMPONEN #{idx + 1}</span>
                <button type="button" onClick={() => e.hapus(b.key)} className="ml-auto rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-600">✕</button>
              </div>
              <div className="mt-1.5 grid gap-1.5 sm:grid-cols-12">
                <div className="sm:col-span-7">
                  <PilihBahanMaster
                    opsi={e.skuList}
                    value={b.komponenSkuId}
                    label={b.komponenSkuId
                      ? [e.skuList.find(x => x.id === b.komponenSkuId)?.sku, b.komponenNama].filter(Boolean).join(' · ')
                      : ''}
                    onPilih={(id, item) => e.ubah(b.key, {
                      komponenSkuId: id,
                      komponenNama: item ? item.nama : '',
                      hargaSatuan: item ? String(item.hargaBaru || '') : b.hargaSatuan,
                    })}
                  />
                </div>
                <div className="sm:col-span-2">
                  <input type="number" value={b.qty} onChange={ev => e.ubah(b.key, { qty: ev.target.value })}
                    placeholder="Qty" className="w-full rounded-lg border px-2 py-1 text-[11px]" />
                </div>
                <div className="sm:col-span-3">
                  <input type="number" value={b.hargaSatuan} onChange={ev => e.ubah(b.key, { hargaSatuan: ev.target.value })}
                    placeholder="HPP/pcs" disabled title="HPP mengikuti Harga Modal SKU"
                    className="w-full rounded-lg border px-2 py-1 text-[11px] disabled:bg-slate-100" />
                </div>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-1.5 text-[10px] text-orange-600">HPP tiap komponen mengikuti Harga Modal (harga beli) SKU tersebut secara otomatis.</p>
      </div>
      {/* Total HPP */}
      <div className="rounded-2xl border-2 border-orange-300 bg-orange-50 p-3">
        <div className="flex items-center justify-between">
          <span className="text-sm font-bold text-orange-800">TOTAL HPP</span>
          <span className="text-lg font-bold text-orange-700">{rupiah(e.hit.totalHpp)}</span>
        </div>
      </div>

      {/* Rekomendasi */}
      {e.hit.totalHpp > 0 && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3">
          <p className="text-xs font-bold text-emerald-800">💰 Rekomendasi Harga Jual per Toko</p>
          <div className="mt-2 space-y-1">
            {e.rekomendasi.map(r => (
              <div key={r.tokoId} className="flex flex-wrap items-center gap-2 rounded-lg bg-white px-2 py-1.5 text-[11px]">
                <span className="font-semibold text-slate-700">{r.marketplace} — {r.tokoNama}</span>
                <span className="text-[10px] text-slate-400">fee {r.feePersen || 0}% · margin {r.targetMargin || 0}%</span>
                <span className="ml-auto font-bold text-emerald-700">{r.hargaJual !== null ? rupiah(r.hargaJual) : '-'}</span>
                {r.marginBersihBaru !== null && <span className="text-[10px] text-slate-500">laba {r.marginBersihBaru.toFixed(1)}%</span>}
                <button type="button" onClick={() => e.setHargaJualBaru(String(r.hargaJual || ''))}
                  className="rounded bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold text-white">Pakai</button>
              </div>
            ))}
          </div>
          <label className="mt-2 flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-slate-600">Harga Jual Baru (Rp)</span>
            <input type="number" value={e.hargaJualBaru} onChange={ev => e.setHargaJualBaru(ev.target.value)}
              placeholder="Kosong = pakai rekomendasi tiap toko" className="rounded-xl border px-2 py-1.5 text-sm" />
          </label>
          <label className="mt-2 flex items-start gap-2 rounded-xl bg-orange-50 p-2 text-[11px] text-orange-800">
            <input type="checkbox" checked={e.autoTayang} onChange={ev => e.setAutoTayang(ev.target.checked)} />
            <span><strong>Auto-tayang ke semua toko MP</strong> — isi otomatis harga rekomendasi sesuai setelan tiap toko (fee, pajak, target margin). Bila "Harga Jual Baru" diisi, harga itu dipakai seragam.</span>
          </label>
          <p className="mt-2 text-[10px] text-slate-400">Setelah dibuat, harga tiap toko otomatis terisi rekomendasi; Task upload MP juga dibuat.</p>
        </div>
      )}

      <div className="flex justify-end gap-2">
        <button onClick={onBatal} className="rounded-xl bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-600">Batal</button>
        <button onClick={() => void e.simpan()} disabled={e.proses}
          className="rounded-xl bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50">
          {e.proses ? '⏳ Menyimpan…' : '💾 Buat SKU Bundling'}
        </button>
      </div>
    </div>
  );
}

