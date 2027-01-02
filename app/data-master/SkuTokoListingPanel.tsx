'use client';

import { useCallback, useEffect, useState } from 'react';
import { rupiah, ringkasListing, hitungListing, analisisDiskon } from '@/app/lib/skuTokoListing';
import { SkuTayangKeTokoLain } from './SkuTayangKeTokoLain';
import { hitungUsulanTayang } from './skuListingUsulan';
import { mintaUbahSku } from './bukaUbahSku';

interface Listing {
  id: string;
  tokoMpId: string;
  tokoNama: string;
  marketplace: string;
  skuMp: string;
  hargaReal: number | null;
  hargaSetelahDiskon: number | null;
  feePersen: number;
  feeNominal: number;
  hppSnapshot: number;
  laba: number | null;
  marginPersen: number | null;
  tayang: boolean;
  terakhirSync: string;
  hargaManual?: number | null;
  diskonPersen?: number;
  diskonNominal?: number;
  sumberHarga?: string;
  targetMarginOverride?: number | null;
  targetMarginEfektif?: number;
  /** Harga usulan dihitung di klien dari HPP + fee toko + target margin. */
  hargaUsulan?: number | null;
  selisih?: number | null;
  targetMargin?: number;
  hargaSistem?: number | null;
  sinkron?: boolean;
}

interface Toko {
  id: string;
  nama: string;
  marketplace: string;
  persenFee?: number;
  feeLain?: number;
  feeNominal?: number;
  targetMargin?: number;
  pajakPersen?: number;
  operasionalPersen?: number;
}

const MP_WARNA: Record<string, string> = {
  shopee: 'bg-orange-100 text-orange-700',
  lazada: 'bg-blue-100 text-blue-700',
  tiktok: 'bg-slate-800 text-white',
  tokopedia: 'bg-emerald-100 text-emerald-700',
};

const warnaMp = (mp: string) => MP_WARNA[String(mp || '').toLowerCase().split(' ')[0]] || 'bg-slate-100 text-slate-600';

const fmtTanggal = (iso: string) => {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
};

/**
 * Panel "Tayang di Marketplace" — pengganti input teks Status Upload Toko.
 * Sumber data: tabel sku_toko_listing (diisi dari upload produk per marketplace per toko).
 */
export function SkuTokoListingPanel({ skuId, hpp, tokoList }: { skuId: string; hpp: number; tokoList: Toko[] }) {
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  /** Listing yang sedang diedit + nilai form-nya. */
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState({ harga: '', diskonPersen: '', diskonNominal: '', targetMargin: '' });
  const [menyimpan, setMenyimpan] = useState(false);

  const load = useCallback(async () => {
    if (!skuId) { setListings([]); return; }
    setLoading(true); setErr('');
    try {
      const res = await fetch(`/api/sku-toko-listing?skuId=${encodeURIComponent(skuId)}`);
      if (!res.ok) throw new Error('gagal');
      const data = await res.json();
      setListings(Array.isArray(data) ? data : []);
    } catch {
      setErr('Gagal memuat data tayang marketplace.');
      setListings([]);
    } finally {
      setLoading(false);
    }
  }, [skuId]);

  useEffect(() => { void load(); }, [load]);

  /** Konfirmasi satu listing → masukkan ke Task Harga (database). */
  const konfirmasiListing = async (l: Listing) => {
    setErr('');
    try {
      const res = await fetch('/api/task-harga', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ aksi: 'konfirmasi', listingIds: [l.id] }),
      });
      const d = await res.json();
      if (!res.ok) { setErr(d?.error || 'Gagal konfirmasi ke task.'); return; }
      await load();
    } catch { setErr('Gagal konfirmasi ke task.'); }
  };

  /** Tetapkan harga sistem listing = harga rekomendasi (dari HPP + setelan toko). */
  const jadikanRekomendasi = async (l: Listing) => {
    setErr('');
    try {
      const res = await fetch('/api/task-harga', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ aksi: 'jadikan-rekomendasi', listingId: l.id }),
      });
      const d = await res.json();
      if (!res.ok) { setErr(d?.error || 'Gagal menghitung rekomendasi.'); return; }
      await load();
    } catch { setErr('Gagal jadikan rekomendasi.'); }
  };

  /** Tetapkan diskon target untuk dipasang di MP. */
  const setDiskon = async (l: Listing, diskonPersen: number) => {
    setErr('');
    try {
      const res = await fetch('/api/task-harga', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ aksi: 'set-diskon', listingId: l.id, diskonPersen }),
      });
      const d = await res.json();
      if (!res.ok) { setErr(d?.error || 'Gagal set diskon.'); return; }
      await load();
    } catch { setErr('Gagal set diskon.'); }
  };

  /** Buka form edit harga untuk satu listing. */
  const bukaEdit = (l: Listing) => {
    setEditId(l.id);
    setForm({
      harga: String(l.hargaManual ?? l.hargaReal ?? ''),
      diskonPersen: String(l.diskonPersen ?? 0),
      diskonNominal: String(l.diskonNominal ?? 0),
      targetMargin: l.targetMarginOverride === null || l.targetMarginOverride === undefined
        ? ''
        : String(l.targetMarginOverride),
    });
  };

  /** Simpan harga & diskon listing yang sedang diedit. */
  const simpanEdit = async () => {
    if (!editId) return;
    setMenyimpan(true); setErr('');
    try {
      const res = await fetch('/api/sku-toko-listing', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editId,
          hargaManual: form.harga.trim() === '' ? null : Number(form.harga),
          diskonPersen: Number(form.diskonPersen) || 0,
          diskonNominal: Number(form.diskonNominal) || 0,
          targetMarginOverride: form.targetMargin.trim() === '' ? null : Number(form.targetMargin),
        }),
      });
      const d = await res.json();
      if (!res.ok) { setErr(d?.error || 'Gagal menyimpan harga.'); return; }
      setEditId(null);
      await load();
    } catch {
      setErr('Gagal menyimpan harga.');
    } finally {
      setMenyimpan(false);
    }
  };

  /** Hitung analisis diskon untuk listing tertentu. */
  const analisa = (l: Listing, diskonUji: number) => {
    const toko = tokoList.find(t => t.id === l.tokoMpId);
    if (!toko) return null;
    // Target margin: form (override) bila diisi, selain itu setelan toko.
    const targetDipakai = form.targetMargin.trim() === ''
      ? (toko.targetMargin || 0)
      : Number(form.targetMargin) || 0;
    return analisisDiskon({
      hargaReal: form.harga.trim() === '' ? (l.hargaReal ?? 0) : Number(form.harga),
      feePersen: (toko.persenFee || 0) + (toko.feeLain || 0),
      feeNominal: toko.feeNominal || 0,
      hpp: hppAktual || 0,
      targetMargin: targetDipakai,
      pajakPersen: toko.pajakPersen || 0,
      operasionalPersen: toko.operasionalPersen || 0,
      diskonUji,
    });
  };

  const ringkasan = ringkasListing(listings);
  const terpetakan = new Set(listings.map(l => l.tokoMpId));
  const belumSinkron = tokoList.filter(t => !terpetakan.has(t.id));
  const hppAktual = hpp > 0 ? hpp : null;

  /** Hitung harga usulan per listing memakai setelan fee & target margin tokonya. */
  const usulan = (l: Listing) => {
    const toko = tokoList.find(t => t.id === l.tokoMpId);
    if (!toko) return null;
    return hitungListing({
      hargaReal: l.hargaManual ?? l.hargaReal ?? 0,
      diskon: Math.min(l.hargaManual ?? l.hargaReal ?? 0, Math.round((l.hargaManual ?? l.hargaReal ?? 0) * (l.diskonPersen || 0) / 100) + (l.diskonNominal || 0)),
      feePersen: (toko.persenFee || 0) + (toko.feeLain || 0),
      feeNominal: toko.feeNominal || 0,
      hpp: hppAktual || 0,
      targetMargin: l.targetMarginOverride ?? toko.targetMargin ?? 0,
      pajakPersen: toko.pajakPersen || 0,
      operasionalPersen: toko.operasionalPersen || 0,
    });
  };

  const rekomendasi = (l: Listing, draft = false) => {
    const toko = tokoList.find(t => t.id === l.tokoMpId);
    if (!toko) return null;
    const target = draft ? (form.targetMargin.trim() === '' ? (toko.targetMargin ?? 0) : Number(form.targetMargin)) : (l.targetMarginOverride ?? toko.targetMargin ?? 0);
    return hitungUsulanTayang({
      harga: draft ? (form.harga.trim() === '' ? (l.hargaReal ?? 0) : Number(form.harga)) : (l.hargaManual ?? l.hargaReal ?? 0),
      hpp: hppAktual ?? 0, feePersen: (toko.persenFee || 0) + (toko.feeLain || 0),
      feeNominal: toko.feeNominal || 0, operasionalPersen: toko.operasionalPersen || 0,
      pajakPersen: toko.pajakPersen || 0, targetMargin: target,
      diskonPersen: draft ? Number(form.diskonPersen) : (l.diskonPersen || 0),
      diskonNominal: draft ? Number(form.diskonNominal) : (l.diskonNominal || 0),
    });
  };

  return (
    <div className="col-span-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-bold text-slate-700">🏪 Tayang di Marketplace</p>
        <button type="button" onClick={() => void load()} className="text-[10px] font-semibold text-brand-600 hover:underline">
          ⟳ Muat ulang
        </button>
      </div>
      <p className="mt-0.5 text-[10px] text-slate-400">
        Tersinkron dari upload produk per marketplace per toko. Fee mengikuti setelan menu Toko Marketplace.
      </p>

      {err && <p className="mt-2 rounded-lg bg-red-50 px-2 py-1.5 text-[11px] text-red-600">{err}</p>}

      {loading ? (
        <p className="mt-2 text-[11px] text-slate-400">⏳ Memuat…</p>
      ) : listings.length === 0 ? (
        <p className="mt-2 rounded-lg bg-white px-2 py-2 text-[11px] text-slate-400">
          Belum ada data. Upload produk marketplace untuk SKU ini agar status tayang tercatat otomatis.
        </p>
      ) : (
        <div className="mt-2 space-y-2">
          {listings.map(l => (
            <div key={l.id} className={`rounded-lg border bg-white p-2.5 ${l.tayang ? 'border-emerald-200' : 'border-slate-200 opacity-70'}`}>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${warnaMp(l.marketplace)}`}>{l.marketplace}</span>
                <span className="text-[11px] font-semibold text-slate-700">{l.tokoNama}</span>
                {l.skuMp && <span className="font-mono text-[9px] text-slate-400">({l.skuMp})</span>}
                <span className={`ml-auto rounded-full px-1.5 py-0.5 text-[9px] font-bold ${l.tayang ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-500'}`}>
                  {l.tayang ? '✅ Tayang' : '⏸ Tidak tayang'}
                </span>
                {l.sinkron ? (
                  <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700" title={`Harga MP sudah sama dengan sistem ${l.hargaSistem ? rupiah(l.hargaSistem) : ''}`}>✅ Sinkron</span>
                ) : l.hargaSistem && l.hargaSistem > 0 && (l.hargaManual ?? l.hargaReal ?? 0) !== l.hargaSistem ? (
                  <button type="button" onClick={() => void konfirmasiListing(l)}
                    className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-700 hover:bg-amber-200" title="Masukkan perubahan harga ini ke Task Harga">
                    ⚠ Konfirmasi ke Task
                  </button>
                ) : null}
                <button type="button" onClick={() => void jadikanRekomendasi(l)} title="Isi harga sistem dengan harga rekomendasi (HPP + fee + target margin toko ini)"
                  className="rounded-full bg-violet-100 px-1.5 py-0.5 text-[9px] font-bold text-violet-700 hover:bg-violet-200">🎯 Rekomendasi</button>
                <button type="button" onClick={() => bukaEdit(l)} title="Edit harga & diskon toko ini"
                  className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-brand-100 hover:text-brand-700">✏️</button>
                {/* Shortcut: buka form Ubah SKU (tab Harga) untuk produk ini tanpa keluar dari panel. */}
                <button type="button" onClick={() => mintaUbahSku({ id: skuId, tabForm: 'harga' })}
                  title="Buka form Ubah SKU (tab Harga) untuk produk ini"
                  className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-brand-100 hover:text-brand-700">✏️ Produk</button>
              </div>

              {/* ── Diskon target untuk dipasang di MP ── */}
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-50 px-2 py-1">
                <span className="text-[9px] font-semibold text-slate-500">Diskon MP target:</span>
                <input type="number" min="0" max="100" defaultValue={l.diskonPersen || 0}
                  onKeyDown={e => { if (e.key === 'Enter') { const v = Number((e.target as HTMLInputElement).value) || 0; void setDiskon(l, v); } }}
                  placeholder="%" className="w-14 rounded border px-1.5 py-0.5 text-[11px]" />
                <button type="button" onClick={(e) => { const inp = (e.currentTarget.previousSibling as HTMLInputElement); void setDiskon(l, Number(inp?.value) || 0); }}
                  className="rounded bg-orange-500 px-2 py-0.5 text-[9px] font-bold text-white hover:bg-orange-600">Set Diskon → Task</button>
              </div>

              {/* ── Form edit harga per toko ── */}
              {editId === l.id && (
                <div className="mt-2 rounded-lg border border-brand-200 bg-brand-50/50 p-2">
                  <div className="grid grid-cols-3 gap-1.5">
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[9px] font-semibold text-slate-500">Harga Tayang</span>
                      <input type="number" value={form.harga}
                        onChange={e => setForm({ ...form, harga: e.target.value })}
                        placeholder={String(l.hargaReal ?? 0)} className="rounded border px-1.5 py-1 text-[11px]" />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[9px] font-semibold text-slate-500">Diskon %</span>
                      <input type="number" value={form.diskonPersen}
                        onChange={e => setForm({ ...form, diskonPersen: e.target.value })}
                        placeholder="0" className="rounded border px-1.5 py-1 text-[11px]" />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[9px] font-semibold text-slate-500">Diskon Rp</span>
                      <input type="number" value={form.diskonNominal}
                        onChange={e => setForm({ ...form, diskonNominal: e.target.value })}
                        placeholder="0" className="rounded border px-1.5 py-1 text-[11px]" />
                    </label>
                  </div>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[9px] font-semibold text-slate-500">
                        Target Margin % <span className="font-normal text-slate-400">(kosong = setelan toko)</span>
                      </span>
                      <input type="number" value={form.targetMargin}
                        onChange={e => setForm({ ...form, targetMargin: e.target.value })}
                        placeholder="ikut toko" className="rounded border px-1.5 py-1 text-[11px]" />
                    </label>
                    <div className="flex items-end">
                      <span className="text-[9px] text-slate-500">
                        {form.targetMargin.trim() === ''
                          ? `Setelan toko: ${tokoList.find(t => t.id === l.tokoMpId)?.targetMargin ?? 0}%`
                          : `Override: ${form.targetMargin}%`}
                      </span>
                    </div>
                  </div>
                  {(() => {
                    const r = rekomendasi(l, true);
                    return r ? <div className="mt-2 rounded bg-white p-2 text-[10px] text-brand-700">
                      Usulan harga tayang: <strong>{rupiah(r.hargaUsulan)}</strong> (perkiraan dengan target dan diskon di atas).
                      <button type="button" onClick={() => setForm({ ...form, harga: String(r.hargaUsulan) })} className="ml-2 rounded bg-brand-600 px-2 py-1 font-bold text-white">Pakai usulan</button>
                    </div> : <p className="mt-2 text-[10px] text-amber-700">Usulan tidak tersedia: periksa HPP, target, diskon dan biaya.</p>;
                  })()}
                  <p className="mt-1 text-[10px] text-slate-500">Usulan = (HPP efektif ÷ (1 − target) + biaya tetap) ÷ (1 − fee − operasional), tambah diskon nominal lalu bagi (1 − diskon %). Persentase dalam bentuk desimal; hasil diperiksa terhadap pembulatan rupiah. Simpan hanya memperbarui data aplikasi, bukan harga marketplace.</p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <button type="button" onClick={() => void simpanEdit()} disabled={menyimpan}
                      className="rounded bg-brand-500 px-2 py-1 text-[10px] font-bold text-white hover:bg-brand-700 disabled:opacity-50">
                      {menyimpan ? '⏳' : '✓ Simpan'}
                    </button>
                    <button type="button" onClick={() => setEditId(null)} className="text-[10px] text-slate-500">Batal</button>
                    <span className="ml-auto text-[9px] text-slate-400">
                      {form.harga.trim() === '' ? 'Kosong = ikut harga upload' : 'Harga manual'}
                    </span>
                  </div>

                  {/* ── Analisis diskon: perbandingan & rekomendasi ── */}
                  {(() => {
                    const diskonVal = Number(form.diskonPersen) || 0;
                    if (diskonVal <= 0 || Number(form.diskonNominal) > 0) return null;
                    const a = analisa(l, diskonVal);
                    if (!a) return null;
                    const turun = a.selisih.margin !== null && a.selisih.margin < 0;
                    return (
                      <div className="mt-2 rounded-lg border border-violet-200 bg-white p-2">
                        <p className="text-[10px] font-bold text-violet-800">📊 Dampak Diskon {diskonVal}%</p>

                        <div className="mt-1 grid grid-cols-3 gap-x-2 gap-y-0.5 text-[10px]">
                          <span className="text-slate-400"></span>
                          <span className="text-center font-semibold text-slate-500">Sebelum</span>
                          <span className="text-center font-semibold text-slate-500">Sesudah</span>

                          <span className="text-slate-400">Margin</span>
                          <span className="text-center font-semibold text-slate-700">
                            {a.sebelum.margin !== null ? `${a.sebelum.margin.toFixed(1)}%` : '-'}
                          </span>
                          <span className={`text-center font-bold ${turun ? 'text-red-600' : 'text-emerald-600'}`}>
                            {a.sesudah.margin !== null ? `${a.sesudah.margin.toFixed(1)}%` : '-'}
                          </span>

                          <span className="text-slate-400">Laba</span>
                          <span className="text-center text-slate-700">
                            {a.sebelum.laba !== null ? rupiah(a.sebelum.laba) : '-'}
                          </span>
                          <span className={`text-center font-semibold ${(a.sesudah.laba ?? 0) >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                            {a.sesudah.laba !== null ? rupiah(a.sesudah.laba) : '-'}
                          </span>
                        </div>

                        <p className="mt-1 text-[9px] font-semibold text-rose-600">
                          Selisih margin: {a.selisih.margin !== null ? `${a.selisih.margin > 0 ? '+' : ''}${a.selisih.margin.toFixed(1)}%` : '-'}
                          {a.selisih.laba !== null && ` • laba ${a.selisih.laba > 0 ? '+' : ''}${rupiah(a.selisih.laba)}`}
                        </p>

                        {a.rekomendasi.hargaTayang !== null ? (
                          <div className="mt-1.5 rounded bg-violet-50 px-1.5 py-1">
                            <p className="text-[10px] font-semibold text-violet-800">
                              💡 Agar margin tetap {a.sebelum.marginTercapai ? 'sesuai target' : 'di target'}:
                              tayang <strong>{rupiah(a.rekomendasi.hargaTayang)}</strong>
                            </p>
                            <p className="text-[9px] text-violet-600">
                              setelah diskon {diskonVal}% = {rupiah(a.rekomendasi.hargaSetelahDiskon)} • margin {a.rekomendasi.margin?.toFixed(1)}%
                              {a.rekomendasi.perluNaik !== null && a.rekomendasi.perluNaik > 0 && ` • perlu naik ${rupiah(a.rekomendasi.perluNaik)}`}
                            </p>
                            <button type="button"
                              onClick={() => setForm({ ...form, harga: String(a.rekomendasi.hargaTayang), diskonPersen: String(diskonVal) })}
                              className="mt-1 rounded bg-violet-600 px-2 py-0.5 text-[9px] font-bold text-white hover:bg-violet-700">
                              Pakai harga ini
                            </button>
                          </div>
                        ) : (
                          a.peringatan.length > 0 && <p className="mt-1 text-[9px] text-amber-600">{a.peringatan.join(' • ')}</p>
                        )}

                        {a.peringatan.length > 0 && a.rekomendasi.hargaTayang !== null && (
                          <p className="mt-1 text-[9px] text-amber-600">{a.peringatan.join(' • ')}</p>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}
              <div className="mt-1.5 grid grid-cols-3 gap-x-2 gap-y-0.5 text-[10px]">
                <span className="text-slate-400">Harga real</span>
                <span className="col-span-2 font-semibold text-slate-800">
                  {rupiah(l.hargaManual ?? l.hargaReal)}
                  {l.sumberHarga === 'manual' && <span className="ml-1 text-[9px] font-normal text-brand-600">(manual)</span>}
                  {((l.diskonPersen ?? 0) > 0 || (l.diskonNominal ?? 0) > 0) && (
                    <span className="ml-1 text-[9px] font-bold text-rose-600">
                      −{(l.diskonPersen ?? 0) > 0 ? `${l.diskonPersen}%` : ''}
                      {(l.diskonPersen ?? 0) > 0 && (l.diskonNominal ?? 0) > 0 ? ' + ' : ''}
                      {(l.diskonNominal ?? 0) > 0 ? rupiah(l.diskonNominal!) : ''}
                    </span>
                  )}
                </span>
                {(() => {
                  const u = usulan(l);
                  const r = rekomendasi(l);
                  if (!u || !r) return null;
                  const kurang = u.marginAktual === null || u.marginAktual < u.targetMargin;
                  const selisihTampil = Math.max(0, r.hargaUsulan - (l.hargaManual ?? l.hargaReal ?? 0));
                  return (
                    <>
                      <span className="text-slate-400">Harga usulan</span>
                      <span className="col-span-2 flex flex-wrap items-center gap-1 font-semibold text-brand-700">
                        {rupiah(r.hargaUsulan)}
                        <span className="text-[9px] font-normal text-slate-400">(target {u.targetMargin}%)</span>
                        {kurang ? (
                          <span className="rounded-full bg-red-100 px-1.5 py-0.5 text-[9px] font-bold text-red-600">
                            ⚠ kurang {rupiah(selisihTampil)}
                            {u.marginAktual !== null && ` • margin ${u.marginAktual.toFixed(1)}%`}
                          </span>
                        ) : (
                          <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700">
                            ✓ target tercapai{u.marginAktual !== null && ` (${u.marginAktual.toFixed(1)}%)`}
                          </span>
                        )}
                      </span>
                    </>
                  );
                })()}
                <span className="text-slate-400">Fee MP</span>
                <span className="col-span-2 text-slate-600">
                  {l.feePersen}%  •  total {rupiah(l.feeNominal)}
                </span>
                {(() => {
                  const u = usulan(l);
                  if (!u) return null;
                  return (
                    <>
                      <span className="text-slate-400"></span>
                      <span className="col-span-2 text-[9px] leading-relaxed text-slate-400">
                        potongan {l.feePersen}% = {rupiah(u.feePotonganPersen)} + biaya tetap {rupiah(u.feeTetap)}
                        {u.operasionalPersen > 0 && <> − operasional {u.operasionalPersen}% {rupiah(u.biayaOperasional)}</>}
                      </span>
                    </>
                  );
                })()}
                <span className="text-slate-400">Laba</span>
                <span className={`col-span-2 font-bold ${(() => {
                  const u = usulan(l);
                  const laba = u ? u.laba : l.laba;
                  return laba === null ? 'text-slate-400' : laba >= 0 ? 'text-emerald-600' : 'text-red-600';
                })()}`}>
                  {(() => {
                    // Pakai hasil hitung LIVE agar konsisten dengan harga usulan.
                    const u = usulan(l);
                    const laba = u ? u.laba : l.laba;
                    const margin = u ? u.marginAktual : l.marginPersen;
                    if (laba === null) return 'HPP belum ada';
                    return `${rupiah(laba)}${margin !== null ? ` • margin ${margin.toFixed(1)}%` : ''}`;
                  })()}
                </span>
                {(() => {
                  const u = usulan(l);
                  if (!u || !u.pajakPersen) return null;
                  return (
                    <>
                      <span className="text-slate-400">Pajak</span>
                      <span className="col-span-2 text-slate-600">
                        {u.pajakPersen}% • HPP efektif {rupiah(u.hppEfektif)}
                      </span>
                    </>
                  );
                })()}
                <span className="text-slate-400">Sync</span>
                <span className="col-span-2 text-slate-500">{fmtTanggal(l.terakhirSync)}</span>
              </div>
            </div>
          ))}
          <div className="rounded-lg bg-brand-50 px-2.5 py-1.5 text-[10px] font-semibold text-brand-700">
            Total laba {ringkasan.jumlahAdaHpp} toko: {rupiah(ringkasan.totalLaba)}
            {ringkasan.jumlahTanpaHpp > 0 && <span className="font-normal text-amber-600"> • {ringkasan.jumlahTanpaHpp} toko tanpa HPP</span>}
          </div>
        </div>
      )}

      {belumSinkron.length > 0 && (
        <div className="mt-2 border-t border-slate-200 pt-2">
          <p className="text-[10px] font-semibold text-slate-400">Belum ada data tayang:</p>
          <div className="mt-1 flex flex-wrap gap-1">
            {belumSinkron.map(t => (
              <span key={t.id} className="rounded-full border border-dashed border-slate-300 px-1.5 py-0.5 text-[9px] text-slate-400">
                {t.marketplace} — {t.nama}
              </span>
            ))}
          </div>
        </div>
      )}

      {hppAktual === null && listings.length > 0 && (
        <p className="mt-2 text-[10px] text-amber-600">⚠ HPP SKU ini masih 0 — laba belum bisa dihitung.</p>
      )}

      {/* Tayangkan ke toko lain dengan harga rekomendasi dari setelan toko */}
      {hppAktual !== null && (
        <div className="mt-3 border-t border-slate-200 pt-2">
          <SkuTayangKeTokoLain skuId={skuId} onSelesai={load} />
        </div>
      )}
    </div>
  );
}
