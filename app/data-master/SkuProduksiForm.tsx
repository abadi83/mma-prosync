'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { rupiah } from '@/app/lib/skuTokoListing';
import { hitungHppProduksi, rekomendasiHargaProduksi } from '@/app/lib/skuProduksi';
import { PilihBahanMaster } from './PilihBahanMaster';
import { PilihKategori } from './PilihKategori';
import { LabelSkuProduksi } from './SkuProduksiInfo';
import { KATEGORI_CADANGAN, opsiKategori, opsiSubKategori, type KategoriPilihan } from '@/app/lib/kategoriSku';

type Tipe = 'bahan_master' | 'bahan_manual' | 'jasa';

interface Baris {
  key: string;
  tipe: Tipe;
  komponenSkuId: string;
  komponenNama: string;
  namaBebas: string;
  qty: string;
  hargaSatuan: string;
}

interface Toko {
  id: string; nama: string; marketplace: string;
  persenFee?: number; feeLain?: number; feeNominal?: number;
  targetMargin?: number; pajakPersen?: number; operasionalPersen?: number;
}

interface SkuMaster { id: string; sku: string; nama: string; hargaBaru: number }

interface HasilCek {
  tersedia: boolean;
  konflik: { sku: string; nama: string } | null;
  mirip: { sku: string; nama: string }[];
  saran: string[];
}

const buatBaris = (tipe: Tipe = 'bahan_master'): Baris => ({
  key: `r-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  tipe, komponenSkuId: '', komponenNama: '', namaBebas: '', qty: '1', hargaSatuan: '',
});

/**
 * Form tambah SKU Produksi: identitas + komponen + jasa + rekomendasi harga.
 */
export function SkuProduksiForm({ tokoList, editId, dariExisting = false, onSelesai, onBatal }: {
  tokoList: Toko[];
  dariExisting?: boolean;
  /** Bila diisi, form berjalan dalam mode EDIT untuk SKU produksi ini. */
  editId?: string | null;
  onSelesai: () => void;
  onBatal: () => void;
}) {
  const [sku, setSku] = useState('');
  const [nama, setNama] = useState('');
  const [kategori, setKategori] = useState('');
  const [subKategori, setSubKategori] = useState('');
  /** Daftar kategori & sub kategori baku (dropdown). */
  const [kategoriDaftar, setKategoriDaftar] = useState<KategoriPilihan[]>([]);
  const [satuan, setSatuan] = useState('pcs');
  const [baris, setBaris] = useState<Baris[]>([buatBaris('bahan_master'), buatBaris('jasa')]);
  const [skuList, setSkuList] = useState<SkuMaster[]>([]);
  const [cek, setCek] = useState<HasilCek | null>(null);
  /** TRUE selama cek-duplikat belum selesai (mencegah simpan dengan hasil usang). */
  const [cekProses, setCekProses] = useState(false);
  const [hargaJual, setHargaJual] = useState('');
  const [terapkanHpp, setTerapkanHpp] = useState(!dariExisting);
  const [err, setErr] = useState('');
  const [proses, setProses] = useState(false);
  const [hasil, setHasil] = useState<any>(null);

  // Muat daftar SKU master untuk dipilih sebagai bahan
  useEffect(() => {
    fetch('/api/sku-master')
      .then(r => (r.ok ? r.json() : []))
      .then(d => setSkuList(Array.isArray(d) ? d : []))
      .catch(() => setSkuList([]));
  }, []);

  // Daftar kategori & sub kategori baku (dropdown). Bila endpoint belum tersedia,
  // pakai daftar cadangan supaya isian tetap bisa dipilih.
  useEffect(() => {
    let aktif = true;
    fetch('/api/kategori-sub')
      .then(r => (r.ok ? r.json() : null))
      .then((d: unknown) => {
        if (!aktif) return;
        const list = Array.isArray(d) ? (d as KategoriPilihan[]) : [];
        setKategoriDaftar(list.length > 0 ? list : KATEGORI_CADANGAN);
      })
      .catch(() => { if (aktif) setKategoriDaftar(KATEGORI_CADANGAN); });
    return () => { aktif = false; };
  }, []);

  // Mode EDIT: muat SKU + komponen yang sudah tersimpan
  useEffect(() => {
    if (!editId) return;
    fetch(`/api/sku-komponen?skuOlahanId=${encodeURIComponent(editId)}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (!d) return;
        const komp = Array.isArray(d.komponen) ? d.komponen : [];
        if (komp.length > 0) {
          setBaris(komp.map((k: any) => ({
            key: `e-${k.id}`,
            tipe: k.tipe,
            komponenSkuId: k.komponenSkuId || '',
            komponenNama: k.komponenNama || '',
            namaBebas: k.namaBebas || '',
            qty: String(k.qty ?? 1),
            hargaSatuan: String(k.hargaSatuan ?? ''),
          })));
        }
      })
      .catch(() => {});
    // Data identitas SKU (endpoint khusus satu SKU — tidak mengunduh seluruh katalog).
    fetch(`/api/sku-master?cek=${encodeURIComponent(editId)}`)
      .then(async r => ({ ok: r.ok, data: await r.json().catch(() => null) }))
      .then(({ ok, data }) => {
        if (!ok || !data || data.error) {
          setErr(data?.error || 'Gagal memuat data SKU yang akan diubah.');
          return;
        }
        setSku(data.sku || '');
        setNama(data.nama || '');
        setKategori(data.kategori || '');
        setSubKategori(data.subKategori || '');
        setSatuan(data.satuan || 'pcs');
        // Kosongkan bila harga jual 0/"" supaya tidak tampil "0" palsu.
        setHargaJual(Number(data.hargaJual) > 0 ? String(data.hargaJual) : '');
      })
      .catch(() => setErr('Gagal memuat data SKU yang akan diubah.'));
  }, [editId]);

  // Cek duplikat saat SKU diketik (debounce sederhana).
  // Saat mode ubah, SKU yang sedang diubah dikecualikan agar kode sendiri tidak
  // dianggap bentrok dan saran kode tidak menawarkan kode itu kembali.
  useEffect(() => {
    if (sku.trim().length < 2) { setCek(null); setCekProses(false); return; }
    setCekProses(true);
    const t = setTimeout(() => {
      const abaikan = editId ? `&abaikan=${encodeURIComponent(editId)}` : '';
      fetch(`/api/sku-master/cek-duplikat?sku=${encodeURIComponent(sku.trim())}${abaikan}`)
        .then(r => (r.ok ? r.json() : null))
        .then(d => setCek(d))
        .catch(() => setCek(null))
        .finally(() => setCekProses(false));
    }, 400);
    return () => clearTimeout(t);
  }, [sku, editId]);

  const ubah = (key: string, patch: Partial<Baris>) =>
    setBaris(prev => prev.map(b => (b.key === key ? { ...b, ...patch } : b)));

  const tambah = (tipe: Tipe) => setBaris(prev => [...prev, buatBaris(tipe)]);
  const hapus = (key: string) => setBaris(prev => (prev.length > 1 ? prev.filter(b => b.key !== key) : prev));

  /** Komponen siap dihitung. */
  const komponenHitung = useMemo(() => baris
    .filter(b => Number(b.hargaSatuan) > 0)
    .map(b => ({
      tipe: b.tipe,
      komponenSkuId: b.komponenSkuId || undefined,
      nama: b.tipe === 'bahan_master' ? b.komponenNama : b.namaBebas,
      qty: b.tipe === 'jasa' ? 1 : Number(b.qty) || 0,
      hargaSatuan: Number(b.hargaSatuan) || 0,
    })), [baris]);

  const hit = useMemo(() => hitungHppProduksi(komponenHitung), [komponenHitung]);

  const rekomendasi = useMemo(() => tokoList.map(t => {
    const r = rekomendasiHargaProduksi(hit.totalHpp, {
      feePersen: t.persenFee || 0, feeLain: t.feeLain || 0, feeNominal: t.feeNominal || 0,
      pajakPersen: t.pajakPersen || 0, operasionalPersen: t.operasionalPersen || 0,
      diskonPersen: 0, targetMargin: t.targetMargin || 0,
    });
    return { toko: t, ...r };
  }), [tokoList, hit.totalHpp]);

  /** Status cek duplikat yang aman dipakai di JSX (null = belum dicek). */
  const statusCek = useMemo(() => {
    if (!cek) return null;
    const konflik = cek.tersedia === false;
    return {
      tersedia: cek.tersedia === true,
      konflik,
      konflikSku: cek.konflik?.sku || '',
      konflikNama: cek.konflik?.nama || '',
      saran: Array.isArray(cek.saran) ? cek.saran : [],
      mirip: Array.isArray(cek.mirip) ? cek.mirip : [],
    };
  }, [cek]);

  /** Simpan SKU produksi + komponen + (opsional) harga jual. */
  const simpan = async () => {
    setErr('');
    if (!sku.trim() || !nama.trim()) { setErr('SKU dan Nama wajib diisi.'); return; }
    if (cekProses) { setErr('Tunggu sebentar — kode SKU masih diperiksa.'); return; }
    // Mode ubah: kode milik SKU ini sendiri tidak dihitung bentrok, tetapi kode
    // milik SKU LAIN tetap ditolak (server juga memeriksa, ini hanya pesan cepat).
    if (statusCek?.konflik) {
      setErr(`SKU "${sku.trim()}" sudah dipakai${
        statusCek.konflikNama ? ` oleh ${statusCek.konflikSku} — ${statusCek.konflikNama}` : ''
      }. Pakai kode lain atau saran yang tersedia.`);
      return;
    }
    if (hit.totalHpp <= 0) { setErr('Isi minimal satu komponen atau biaya jasa dengan harga.'); return; }

    setProses(true);
    try {
      let skuId = editId || '';

      if (!skuId) {
        // 1a. Buat SKU baru di master. buatBaru=true mencegah upsert menimpa SKU lama.
        const resSku = await fetch('/api/sku-master', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sku: sku.trim(), nama: nama.trim(), kategori, subKategori, satuan,
            grade: '', kodeSupplierVarian: '', statusEditGambar: '', statusUploadToko: '',
            supplier: '', hargaModalLama: 0, hargaBaru: 0, hargaJual: 0,
            diskonPersen: 0, hargaDiskon: 0, minStok: 0, aktif: 1,
            videoKonten: false, gambarToko: '', paketBesar: false,
            parentSku: '', tipeStok: 'mandiri',
            buatBaru: true,
          }),
        });
        const dataSku = await resSku.json().catch(() => ({}));
        if (!resSku.ok) { setErr(dataSku?.error || 'Gagal membuat SKU.'); return; }
        skuId = dataSku?.item?.id;
        if (!skuId) { setErr('SKU tersimpan tetapi id tidak ditemukan.'); return; }
      } else {
        // 1b. Mode edit: perbarui identitas SKU
        const resSku = await fetch('/api/sku-master', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: skuId, sku: sku.trim(), nama: nama.trim(), kategori, subKategori, satuan }),
        });
        if (!resSku.ok) {
          const e = await resSku.json().catch(() => ({}));
          setErr(e?.error || 'Gagal memperbarui SKU.');
          return;
        }
      }

      // 2. Simpan komponen + terapkan HPP
      const resKomp = await fetch('/api/sku-komponen', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          skuOlahanId: skuId,
          komponen: baris
            .filter(b => Number(b.hargaSatuan) > 0)
            .map(b => ({
              tipe: b.tipe,
              komponenSkuId: b.tipe === 'bahan_master' ? b.komponenSkuId : null,
              namaBebas: b.tipe === 'bahan_master' ? '' : b.namaBebas,
              qty: b.tipe === 'jasa' ? 1 : Number(b.qty) || 0,
              hargaSatuan: Number(b.hargaSatuan) || 0,
              satuan: b.tipe === 'jasa' ? 'jasa' : satuan,
            })),
          terapkanHpp,
          hargaJual: Number(hargaJual) > 0 ? Number(hargaJual) : undefined,
        }),
      });
      const dataKomp = await resKomp.json().catch(() => ({}));
      if (!resKomp.ok) { setErr(dataKomp?.error || 'SKU dibuat, tetapi komponen gagal disimpan.'); return; }

      setHasil({
        sku: sku.trim(),
        nama: nama.trim(),
        totalHpp: dataKomp?.totalHpp ?? hit.totalHpp,
        rekomendasi: Array.isArray(dataKomp?.rekomendasi) ? dataKomp.rekomendasi : [],
        edit: Boolean(editId),
      });
    } catch {
      setErr('Gagal menyimpan. Coba lagi.');
    } finally {
      setProses(false);
    }
  };

  if (hasil) {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
        <p className="text-lg font-bold text-emerald-800">
          {hasil.edit ? '✏️ Perubahan SKU Produksi Tersimpan' : '✅ SKU Produksi Tersimpan'}
        </p>
        <p className="mt-1 text-sm text-emerald-700">
          <strong>{hasil.nama}</strong> ({hasil.sku}) — HPP {rupiah(hasil.totalHpp)}
        </p>
        <div className="mt-3 space-y-1 rounded-xl bg-white p-3 text-xs">
          <p className="font-semibold text-slate-700">Rekomendasi harga jual:</p>
          {(hasil.rekomendasi || []).length === 0 && (
            <p className="text-[11px] text-slate-400">
              Belum ada toko marketplace dengan target margin — setel target margin di menu Toko untuk melihat rekomendasi.
            </p>
          )}
          {(hasil.rekomendasi || []).map((r: any) => (
            <div key={r.tokoMpId} className="flex flex-wrap items-center gap-2 border-b border-slate-100 py-1 last:border-0">
              <span className="font-semibold text-slate-700">{r.marketplace} — {r.tokoNama}</span>
              <span className="ml-auto font-semibold text-brand-700">{r.hargaJual !== null ? rupiah(r.hargaJual) : '-'}</span>
              {r.margin !== null && r.margin !== undefined && <span className="text-emerald-600">margin {Number(r.margin).toFixed(1)}%</span>}
            </div>
          ))}
        </div>
        <div className="mt-4 flex gap-2">
          <button onClick={onSelesai} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">Selesai</button>
          {!hasil.edit && (
            <button onClick={() => { setHasil(null); setSku(''); setNama(''); setKategori(''); setSubKategori(''); setCek(null); setBaris([buatBaris('bahan_master'), buatBaris('jasa')]); setHargaJual(''); }}
              className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-slate-600">+ Tambah lagi</button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-800">{editId ? '✏️ Ubah SKU Produksi' : '🔧 Tambah SKU Produksi'}</h2>
          <p className="text-xs text-slate-500">Komponen dari Master SKU atau bahan manual bebas.</p>
        </div>
        <button onClick={onBatal} className="rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-600">← Kembali</button>
      </div>

      {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600" role="alert">{err}</p>}

      <div className="rounded-2xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold text-slate-700">📋 Identitas Produk</p>
          <LabelSkuProduksi hpp={hit.totalHpp} />
        </div>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-slate-600">SKU Produksi *</span>
            <input value={sku} onChange={e => setSku(e.target.value)} placeholder="cth: LM-WASTAFEL"
              className={`rounded-xl border px-2 py-1.5 text-sm ${statusCek?.konflik ? 'border-red-300' : 'border-slate-200'} focus:border-brand-500 focus:outline-none`} />
            {editId && (
              <span className="text-[10px] text-slate-400">Mode ubah — kode SKU boleh tetap sama.</span>
            )}
            {statusCek?.konflik && (
              <div className="rounded-lg bg-red-50 px-2 py-1 text-[10px] text-red-600">
                ⚠ Sudah dipakai: {statusCek.konflikSku}{statusCek.konflikNama ? ` — ${statusCek.konflikNama}` : ''}
                {statusCek.saran.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {statusCek.saran.map(s => (
                      <button key={s} type="button" onClick={() => setSku(s)} className="rounded bg-white px-1.5 py-0.5 font-semibold text-red-700">{s}</button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {cekProses && sku.trim().length >= 2 && !statusCek?.konflik && (
              <span className="text-[10px] text-slate-400">⏳ Memeriksa kode…</span>
            )}
            {statusCek?.tersedia && <span className="text-[10px] text-emerald-600">✓ Kode tersedia</span>}
            {statusCek?.tersedia && statusCek.mirip.length > 0 && (
              <span className="text-[10px] text-amber-600">Mirip: {statusCek.mirip.map(m => m.sku).join(', ')}</span>
            )}
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-slate-600">Nama Produk *</span>
            <input value={nama} onChange={e => setNama(e.target.value)} placeholder="cth: Lemari Portable Wastafel"
              className="rounded-xl border border-slate-200 px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none" />
          </label>
          <PilihKategori
            label="Kategori"
            value={kategori}
            opsi={opsiKategori(kategoriDaftar)}
            onChange={v => { setKategori(v); setSubKategori(''); }}
            labelProps={{ className: 'flex flex-col gap-1' }}
          />
          <PilihKategori
            label="Sub Kategori"
            value={subKategori}
            kategori={kategori}
            opsi={opsiSubKategori(kategoriDaftar, kategori)}
            placeholder={kategori ? '— Pilih —' : '— Pilih kategori dulu —'}
            onChange={setSubKategori}
            labelProps={{ className: 'flex flex-col gap-1' }}
          />
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-slate-600">Satuan</span>
            <input value={satuan} onChange={e => setSatuan(e.target.value)}
              className="rounded-xl border border-slate-200 px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none" />
          </label>
        </div>
      </div>

      {/* ── Komponen & jasa ── */}
      <div className="rounded-2xl border border-violet-200 bg-violet-50/40 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold text-violet-800">🧱 Komponen Bahan &amp; Biaya Jasa</p>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => tambah('bahan_master')} className="rounded-lg bg-violet-600 px-2 py-1 text-[10px] font-bold text-white">+ Bahan Master</button>
            <button type="button" onClick={() => tambah('bahan_manual')} className="rounded-lg bg-slate-600 px-2 py-1 text-[10px] font-bold text-white">+ Bahan Manual</button>
            <button type="button" onClick={() => tambah('jasa')} className="rounded-lg bg-amber-600 px-2 py-1 text-[10px] font-bold text-white">+ Biaya Jasa</button>
          </div>
        </div>

        <div className="mt-2 space-y-1.5">
          {baris.map((b, idx) => (
            <div key={b.key} className="rounded-lg border border-violet-200 bg-white p-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-violet-100 px-1.5 py-0.5 text-[9px] font-bold text-violet-700">
                  {b.tipe === 'bahan_master' ? '🔗 MASTER' : b.tipe === 'bahan_manual' ? '📝 MANUAL' : '🔨 JASA'}
                </span>
                <span className="text-[10px] text-slate-400">#{idx + 1}</span>
                <button type="button" onClick={() => hapus(b.key)} className="ml-auto rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-600">✕</button>
              </div>

              <div className="mt-1.5 grid gap-1.5 sm:grid-cols-12">
                <div className="sm:col-span-6">
                  {b.tipe === 'bahan_master' ? (
                    <PilihBahanMaster
                      opsi={skuList.filter(item => item.id !== editId)}
                      value={b.komponenSkuId}
                      label={b.komponenSkuId
                        ? [skuList.find(x => x.id === b.komponenSkuId)?.sku, b.komponenNama]
                            .filter(Boolean).join(' · ')
                        : ''}
                      onPilih={(id, item) =>
                        ubah(b.key, {
                          komponenSkuId: id,
                          komponenNama: item ? item.nama : '',
                          hargaSatuan: item ? String(item.hargaBaru || '') : b.hargaSatuan,
                        })
                      }
                    />
                  ) : (
                    <input value={b.namaBebas} onChange={e => ubah(b.key, { namaBebas: e.target.value })}
                      placeholder={b.tipe === 'jasa' ? 'cth: Pengecatan / Pembuatan' : 'cth: Kayu Triplex 3mm'}
                      className="w-full rounded-lg border px-2 py-1 text-[11px]" />
                  )}
                </div>
                <div className="sm:col-span-2">
                  <input type="number" value={b.qty} onChange={e => ubah(b.key, { qty: e.target.value })}
                    placeholder="Qty" disabled={b.tipe === 'jasa'}
                    className="w-full rounded-lg border px-2 py-1 text-[11px] disabled:bg-slate-100" />
                </div>
                <div className="sm:col-span-3">
                  <input type="number" value={b.hargaSatuan} onChange={e => ubah(b.key, { hargaSatuan: e.target.value })}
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

        <p className="mt-1.5 text-[10px] text-violet-600">🔗 Bahan Master: harga mengikuti HPP terbaru SKU tersebut.</p>
      </div>

      {/* ── Total HPP ── */}
      <div className="rounded-2xl border-2 border-brand-300 bg-brand-50 p-3">
        <div className="grid grid-cols-3 gap-2 text-[11px]">
          <div><span className="text-slate-500">Master ({hit.jumlahMaster})</span><p className="font-semibold text-slate-800">{rupiah(hit.subtotalMaster)}</p></div>
          <div><span className="text-slate-500">Manual ({hit.jumlahManual})</span><p className="font-semibold text-slate-800">{rupiah(hit.subtotalManual)}</p></div>
          <div><span className="text-slate-500">Jasa ({hit.jumlahJasa})</span><p className="font-semibold text-slate-800">{rupiah(hit.subtotalJasa)}</p></div>
        </div>
        <div className="mt-2 flex items-center justify-between border-t border-brand-200 pt-2">
          <span className="text-sm font-bold text-brand-800">TOTAL HPP</span>
          <span className="text-lg font-bold text-brand-700">{rupiah(hit.totalHpp)}</span>
        </div>
        {hit.alasan.length > 0 && <p className="mt-1 text-[10px] text-amber-600">{hit.alasan.slice(0, 2).join(' • ')}</p>}
      </div>

      {/* ── Rekomendasi harga per toko ── */}
      {hit.totalHpp > 0 && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3">
          <p className="text-xs font-bold text-emerald-800">💰 Rekomendasi Harga Jual (dari setelan toko)</p>
          <div className="mt-2 space-y-1">
            {rekomendasi.map(r => (
              <div key={r.toko.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-white px-2 py-1.5 text-[11px]">
                <span className="font-semibold text-slate-700">{r.toko.marketplace} — {r.toko.nama}</span>
                <span className="text-[10px] text-slate-400">fee {r.toko.persenFee || 0}% · margin {r.toko.targetMargin || 0}%</span>
                <span className="ml-auto font-bold text-emerald-700">{r.hargaJual !== null ? rupiah(r.hargaJual) : '-'}</span>
                {r.margin !== null && <span className="text-[10px] text-slate-500">{r.margin.toFixed(1)}%</span>}
                <button type="button" onClick={() => setHargaJual(String(r.hargaJual || ''))}
                  className="rounded bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold text-white">Pakai</button>
              </div>
            ))}
          </div>
          <label className="mt-2 flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-slate-600">Harga Jual yang dipakai (Rp)</span>
            <input type="number" value={hargaJual} onChange={e => setHargaJual(e.target.value)}
              placeholder="Pilih dari rekomendasi atau ketik sendiri"
              className="rounded-xl border px-2 py-1.5 text-sm" />
          </label>
        </div>
      )}

      {dariExisting && (
        <label className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
          <input type="checkbox" checked={terapkanHpp} onChange={e => setTerapkanHpp(e.target.checked)} />
          <span>Terapkan HPP produksi sebagai harga beli SKU. Jika tidak dicentang, harga beli lama tetap dipertahankan.</span>
        </label>
      )}
      <div className="flex justify-end gap-2">
        <button onClick={onBatal} className="rounded-xl bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-600">Batal</button>
        <button onClick={() => void simpan()} disabled={proses}
          className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50">
          {proses ? '⏳ Menyimpan…' : (editId ? '💾 Simpan Perubahan' : '💾 Simpan SKU Produksi')}
        </button>
      </div>
    </div>
  );
}


