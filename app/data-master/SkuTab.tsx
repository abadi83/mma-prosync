'use client';
import { todayLocal } from '@/app/lib/dateLocal';
import { SkuPricingNote } from './SkuPricingNote';

import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';

/**
 * Ambil JSON dengan batas waktu + pembatalan.
 *
 * Bug yang diperbaiki: saat form Ubah SKU dibuka, foto SKU diambil lewat fetch tanpa
 * batas waktu. Bila request itu menggantung (server lambat / koneksi putus), status
 * "memuat gambar" tidak pernah selesai sehingga tombol **Batal**, **✕**, dan
 * **Simpan/Update** tetap disabled — form terlihat freeze dan tidak bisa ditutup.
 * Sekarang permintaan selalu selesai (berhasil, gagal, atau timeout) sehingga tombol
 * kembali aktif; data produk tetap tampil walau fotonya gagal dimuat.
 */
async function ambilJson(url: string, timeoutMs = 12000): Promise<any | null> {
  if (typeof AbortController === 'undefined') {
    try { const r = await fetch(url); return r.ok ? await r.json() : null; } catch { return null; }
  }
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctl.signal });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

import * as XLSX from 'xlsx';
import { buildSkuWorkbook } from './skuExport';
import { fetchSkuImage } from './skuImageUrl';
import { useSkus, type SkuItem } from '@/app/context/SkuContext';
import { deteksiParentSku, resolveSkuStok } from '@/app/lib/skuParent';
import { rupiah } from '@/app/lib/skuTokoListing';
import { hitungHargaWeb, hitungHargaReseller, type HargaKanalSettings } from '@/app/lib/hargaKanal';
import { ModalConfirm } from './modals';
import { SkuTokoListingPanel } from './SkuTokoListingPanel';
import { SkuTokoTayangRingkas } from './SkuTokoTayangRingkas';
import { SkuMpTidakCocokPanel } from './SkuMpTidakCocokPanel';
import { SkuHppAlertPanel } from './SkuHppAlertPanel';
import SkuTableScroll from './SkuTableScroll';
import { BadgeProduksi } from './BadgeProduksi';
import { BadgeVarian } from './BadgeVarian';
import { BadgeBundling } from './BadgeBundling';
import { LabelSkuProduksi, PanelKomponenProduksi } from './SkuProduksiInfo';
import { PanelKomponenVarian } from './PanelKomponenVarian';
import { EVENT_UBAH_SKU, type DetailUbahSku } from './bukaUbahSku';
import { PilihKategori } from './PilihKategori';
import {
  KATEGORI_CADANGAN, kategoriDariSub, opsiKategori, opsiSubKategori,
  type KategoriPilihan,
} from '@/app/lib/kategoriSku';

/**
 * Buka tab 🔧 SKU Produksi di halaman Data Master.
 * Form SKU hanya "menitipkan" permintaan lewat event — halaman yang memutuskan,
 * jadi alur simpan/ubah di Master SKU tidak berubah.
 * `detail.tab` dipakai Data Master untuk langsung membuka tab tersebut.
 */
function bukaTabProduksi() {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent('data-master-tab', { detail: { tab: 'produksi' } }));
  } catch {}
}

/* ── helper: ekstrak marketplace dari status upload ── */
function extractMarketplaces(status: string): { name: string; color: string }[] {
  if (!status || status === 'nan') return [];
  const mp: { name: string; color: string }[] = [];
  const parts = status.split('|');
  for (const p of parts) {
    const trimmed = p.trim();
    if (!trimmed) continue;
    const name = trimmed.split('—')[0]?.trim() || trimmed;
    const colors: Record<string, string> = { Shopee: 'bg-orange-100 text-orange-700', Tokopedia: 'bg-green-100 text-green-700', Lazada: 'bg-purple-100 text-purple-700', 'TikTok Shop': 'bg-slate-100 text-slate-700', Bukalapak: 'bg-red-100 text-red-700', Blibli: 'bg-blue-100 text-blue-700', Website: 'bg-violet-100 text-violet-700' };
    mp.push({ name, color: colors[name] || 'bg-slate-100 text-slate-600' });
  }
  return mp;
}

/* ── warna persentase perubahan harga ── */
function perubahanColor(p: string): string {
  if (!p || p.startsWith('??')) return 'text-slate-400';
  const num = parseFloat(p.replace(/[^0-9.-]/g, ''));
  if (isNaN(num)) return 'text-slate-400';
  if (num > 0) return 'text-red-500';
  if (num < 0) return 'text-emerald-500';
  return 'text-slate-400';
}

/* ── Rekam aktivitas user ke server (audit trail → KPI kinerja) ──
   Identitas user diambil server dari cookie login, klien cuma kirim aksinya. */
function recordAktivitas(entries: { aksi: string; sku?: string; nama?: string; detail: any }[]) {
  if (typeof window === 'undefined') return;
  try {
    fetch('/api/activity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entries: entries.map(e => ({
          modul: 'sku', aksi: e.aksi, refLabel: e.sku,
          detail: { sku: e.sku, nama: e.nama, ...(e.detail || {}) },
        })),
      }),
    });
  } catch {}
}

/* ── Kompres gambar ke max N px (otomatis jadi kecil) ── */
function resizeToMax(src: Blob | string, max: number, mime: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = typeof src === 'string' ? src : URL.createObjectURL(src);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) { reject(new Error('no canvas')); return; }
        if (mime !== 'image/png') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL(mime, 0.8));
      } catch (e) { reject(e); }
      if (typeof src !== 'string') URL.revokeObjectURL(url);
    };
    img.onerror = () => reject(new Error('gagal load gambar'));
    img.src = url;
  });
}

/* ── Proses foto SKU: compress → hapus background (AI client-side) → fallback compress biasa ──
   Library AI dimuat dari CDN saat runtime (webpackIgnore) supaya tidak bikin error bundling. */
async function processSkuGambar(file: File): Promise<string> {
  // Coba hapus background (client-side AI, tanpa API key)
  try {
    const mod: any = await import(/* webpackIgnore: true */ 'https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm');
    const removeBackground = mod?.removeBackground ?? mod?.default?.removeBackground ?? mod?.default;
    if (typeof removeBackground === 'function') {
      const blob = await removeBackground(file, { output: { format: 'image/png', quality: 0.8 } });
      const png = await resizeToMax(blob, 256, 'image/png');
      if (png && png.length < 600_000) return png;
    }
  } catch (e) { console.warn('Hapus background gagal, pakai gambar biasa:', e); }
  // Fallback: compress biasa (JPEG)
  return resizeToMax(file, 256, 'image/jpeg');
}

export function SkuTab() {
  const { skus, setSkus } = useSkus();
  const [search, setSearch] = useState('');
  const [urutan, setUrutan] = useState('terbaru');
  const [relasiFilter, setRelasiFilter] = useState('semua');
  const [hppFilter, setHppFilter] = useState<'semua' | 'tanpa-hpp' | 'tanpa-hj'>('semua');
  /** Filter berbasis data marketplace yang di-upload. */
  const [mpFilter, setMpFilter] = useState<'semua' | 'mp-rugi' | 'mp-tanpa' | 'mp-ada'>('semua');
  /** Filter tipe SKU: biasa / produksi / dipakai sebagai bahan. */
  const [tipeFilter, setTipeFilter] = useState<'semua' | 'produksi' | 'biasa'>('semua');
  /** Filter kategori (nama) — pencocokan tidak peka huruf besar/kecil. */
  const [kategoriFilter, setKategoriFilter] = useState('semua');
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [tokoList, setTokoList] = useState<{ id: string; nama: string; marketplace: string; persenFee?: number; feeLain?: number; feeNominal?: number; targetMargin?: number; pajakPersen?: number }[]>([]);
  useEffect(() => {
    fetch('/api/marketplace-toko').then(r => r.ok ? r.json() : []).then(d => setTokoList(Array.isArray(d) ? d : [])).catch(() => {});
  }, []);
  const [kanalSettings, setKanalSettings] = useState<HargaKanalSettings>({ pajakPersen: 0, operasionalPersen: 0, marginWebPersen: 0, marginResellerPersen: 0 });
  useEffect(() => {
    fetch('/api/info-toko').then(r => r.ok ? r.json() : null).then(d => {
      if (d) setKanalSettings({ pajakPersen: Number(d.pajakPersen) || 0, operasionalPersen: Number(d.operasionalPersen) || 0, marginWebPersen: Number(d.marginWebPersen) || 0, marginResellerPersen: Number(d.marginResellerPersen) || 0 });
    }).catch(() => {});
  }, []);
  const [f, setF] = useState({ sku: '', nama: '', grade: '', kodeSupplierVarian: '', statusEditGambar: '', statusUploadToko: '', supplier: '', kategori: '', subKategori: '', satuan: 'pcs', hargaModalLama: '', hargaBaru: '', hargaJual: '', diskonPersen: '', hargaDiskon: '', minStok: '', aktif: 1, videoKonten: false, gambarToko: '', paketBesar: false, parentSku: '', tipeStok: 'mandiri' });

  /* ── Daftar kategori & sub kategori baku (sumber dropdown isian SKU) ──
     Kategori tetap disimpan sebagai teks, jadi bila endpoint belum tersedia
     (mis. migrasi belum dijalankan) form tetap bisa dipakai dengan daftar cadangan. */
  const [kategoriDaftar, setKategoriDaftar] = useState<KategoriPilihan[]>([]);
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

  /** Kategori yang sudah terpakai di data SKU (supaya nilai lama tetap bisa dipilih). */
  const kategoriTerpakai = useMemo(
    () => Array.from(new Set(skus.map(s => (s.kategori || '').trim()).filter(Boolean))),
    [skus]
  );
  /**
   * Daftar kategori yang ada di data SKU untuk dropdown filter.
   * Digabung tanpa peka huruf besar/kecil ("Material Dasar" vs " material dasar ")
   * supaya tidak muncul pilihan ganda, lalu diurutkan menurut abjad.
   */
  const kategoriFilterOptions = useMemo(() => {
    const unik = new Map<string, string>();
    for (const k of kategoriTerpakai) {
      const nama = k.trim();
      if (!nama) continue;
      const kunci = nama.toLowerCase();
      if (!unik.has(kunci)) unik.set(kunci, nama);
    }
    return Array.from(unik.values()).sort((a, b) => a.localeCompare(b, 'id', { sensitivity: 'base' }));
  }, [kategoriTerpakai]);
  /** Set nama kategori resmi (terdaftar di kategori_sub) — untuk hilite merah di tabel. */
  const kategoriResmiSet = useMemo(
    () => new Set(kategoriDaftar.map(k => k.nama.trim().toLowerCase()).filter(Boolean)),
    [kategoriDaftar]
  );
  /** Sub kategori yang sudah terpakai, per kategori terpilih. */
  const subTerpakai = useMemo(
    () => {
      const kunci = (f.kategori || '').trim().toLowerCase();
      if (!kunci) return [];
      return Array.from(new Set(
        skus
          .filter(s => (s.kategori || '').trim().toLowerCase() === kunci)
          .map(s => (s.subKategori || '').trim())
          .filter(Boolean)
      ));
    },
    [skus, f.kategori]
  );
  const opsiKategoriTersedia = useMemo(
    () => opsiKategori(kategoriDaftar, kategoriTerpakai),
    [kategoriDaftar, kategoriTerpakai]
  );
  const opsiSubTersedia = useMemo(
    () => opsiSubKategori(kategoriDaftar, f.kategori, subTerpakai),
    [kategoriDaftar, f.kategori, subTerpakai]
  );

  const [ferr, setFerr] = useState('');
  const [uploading, setUploading] = useState(false);
  /** TRUE selama satu SKU sedang disimpan (mencegah klik ganda + menampilkan status). */
  const [menyimpan, setMenyimpan] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const hargaBaruManual = useRef(false);
  const hargaDiskonManual = useRef(false);

  /* ── Foto SKU (compress + background dihapus otomatis) ── */
  const [fotoUrl, setFotoUrl] = useState('');
  const [foto, setFoto] = useState('');
  const [fotoDirty, setFotoDirty] = useState(false);
  const [gambarLoading, setGambarLoading] = useState(false);

  interface PurchaseHistory {
    id: string; sku: string; supplier: string; hargaLama: number; hargaBaru: number;
    persentase: string; tanggal: string;
  }
  const [purchaseHistory, setPurchaseHistory] = useState<PurchaseHistory[]>([]);

  const calcPersentase = (lama: number, baru: number): string => {
    if (!lama || lama === 0) return baru > 0 ? '+100.00%' : '0.00%';
    const pct = ((baru - lama) / lama) * 100;
    return `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`;
  };

  const setHargaModalLama = (val: string) => {
    setF(p => {
      const newVal = { ...p, hargaModalLama: val };
      if (!hargaBaruManual.current && val && (+val > 0)) newVal.hargaBaru = val;
      return newVal;
    });
  };
  const setHargaBaru = (val: string) => {
    hargaBaruManual.current = true;
    setF(p => ({ ...p, hargaBaru: val }));
  };

  /* ── Harga Discount: % auto-hitung dari Harga Jual, bisa di-override manual ── */
  const hitungDiskon = (hargaJual: number, persen: number) => Math.max(0, Math.round(hargaJual * (100 - persen) / 100));
  const setDiskonPersen = (val: string) => {
    setF(p => {
      const next = { ...p, diskonPersen: val };
      const persen = +val || 0;
      if (!hargaDiskonManual.current && p.hargaJual && persen > 0) next.hargaDiskon = String(hitungDiskon(+p.hargaJual, persen));
      else if (!hargaDiskonManual.current && (!persen || persen <= 0)) next.hargaDiskon = '';
      return next;
    });
  };
  const setHargaDiskon = (val: string) => {
    hargaDiskonManual.current = true;
    setF(p => ({ ...p, hargaDiskon: val }));
  };
  const setHargaJual = (val: string) => {
    setF(p => {
      const next = { ...p, hargaJual: val };
      const persen = +p.diskonPersen || 0;
      if (!hargaDiskonManual.current && val && persen > 0) next.hargaDiskon = String(hitungDiskon(+val, persen));
      return next;
    });
  };

  const [calc, setCalc] = useState({ potonganMarketplace: '', biayaTetap: '1250', ekspetasiKeuntungan: '', diskon: '' });
  const [showCalc, setShowCalc] = useState(false);
  const [hasilCalc, setHasilCalc] = useState<null | { baseHj: number; hj: number; hargaDiskon: number; profitTurun: number }>(null);

  /** Tab aktif pada modal Tambah/Ubah SKU. */
  type SkuTabKey = 'dasar' | 'harga' | 'toko' | 'konten';
  const [formTab, setFormTab] = useState<SkuTabKey>('dasar');

  const hitungHargaJual = () => {
    const hb = +f.hargaBaru || 0; const pm = +calc.potonganMarketplace || 0; const bt = +calc.biayaTetap || 0; const ek = +calc.ekspetasiKeuntungan || 0; const d = +calc.diskon || 0;
    if (!hb || !pm || !ek) { setFerr('Isi Harga Baru, Potongan Marketplace %, dan Ekspetasi Keuntungan % terlebih dahulu.'); return; }
    if (pm >= 100) { setFerr('Potongan Marketplace tidak boleh ≥ 100%.'); return; }
    if (d < 0 || d >= 100) { setFerr('Diskon harus antara 0–99%.'); return; }

    // HJ lama: harga efektif yang menghasilkan keuntungan target TANPA diskon
    const baseHj = Math.round((hb * (1 + ek / 100) + bt) / (1 - pm / 100));
    // HJ baru: dinaikkan supaya setelah diskon d%, harga efektif = baseHj (keuntungan tetap target)
    const hj = d > 0 ? Math.round(baseHj / (1 - d / 100)) : baseHj;
    const hargaDiskon = d > 0 ? Math.round(hj * (1 - d / 100)) : 0;

    // Kalau HJ TIDAK dinaikkan lalu tetap dikasih diskon → keuntungan bersih efektif turun jadi berapa %
    const pEff = Math.round(baseHj * (1 - d / 100));
    const profitEfektif = pEff * (1 - pm / 100) - bt - hb;
    const profitTurun = hb > 0 ? Math.round((profitEfektif / hb) * 1000) / 10 : 0;

    setF(p => ({
      ...p,
      hargaJual: String(hj),
      diskonPersen: d > 0 ? String(d) : p.diskonPersen,
      hargaDiskon: d > 0 ? String(hargaDiskon) : p.hargaDiskon,
    }));
    if (d > 0) hargaDiskonManual.current = false;
    setHasilCalc({ baseHj, hj, hargaDiskon, profitTurun });
    setFerr('');
  };

  const ambilFotoUrl = async () => {
    if (gambarLoading || !fotoUrl.trim()) return;
    setFerr('');
    setGambarLoading(true);
    try {
      const file = await fetchSkuImage(fotoUrl);
      const bitmap = await createImageBitmap(file);
      bitmap.close();
      setFoto(await processSkuGambar(file));
      setFotoDirty(true);
      setFotoUrl('');
    } catch (err) {
      setFerr(err instanceof Error ? err.message : 'Gagal memproses gambar dari URL.');
    } finally {
      setGambarLoading(false);
    }
  };

  /* ── Pilih & proses foto SKU ── */
  const onPilihGambar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setGambarLoading(true);
    try {
      const hasil = await processSkuGambar(file);
      setFoto(hasil);
      setFotoDirty(true);
    } catch {
      setFerr('Gagal memproses gambar. Coba file lain.');
    }
    setGambarLoading(false);
  };

  // 🔗 Relasi SKU induk <-> varian: klasifikasi status tiap SKU untuk badge di tabel.
  //    - 'induk'  : SKU ini menjadi induk (ada varian yang menginduk ke dia)
  //    - 'varian' : SKU ini varian yang share stok (menginduk ke induk)
  //    - 'mandiri': stok sendiri (tidak terlibat relasi)
  const relasiInduk = useMemo(() => {
    const map = new Map<string, { status: 'induk' | 'varian' | 'mandiri'; parent: string }>();
    for (const s of skus) {
      const isShare = (s.tipeStok || 'mandiri') === 'share';
      const resolved = isShare ? resolveSkuStok(s.sku, s.parentSku, s.tipeStok) : s.sku;
      if (isShare && resolved !== s.sku) {
        // Varian share stok → menginduk
        map.set(s.sku, { status: 'varian', parent: resolved });
      } else {
        // Cek apakah ada varian lain yang menginduk ke SKU ini
        const hasAnak = skus.some(v => v.sku !== s.sku && (v.tipeStok || 'mandiri') === 'share' && resolveSkuStok(v.sku, v.parentSku, v.tipeStok) === s.sku);
        map.set(s.sku, { status: hasAnak ? 'induk' : 'mandiri', parent: '' });
      }
    }
    return map;
  }, [skus]);

  /* ── Harga MP existing dari upload produk marketplace (tabel sku_toko_listing) ── */
  type ListingRingkas = { tokoNama: string; marketplace: string; hargaReal: number | null; laba: number | null; marginPersen: number | null; tayang: boolean };
  const [mpHarga, setMpHarga] = useState<Map<string, ListingRingkas[]>>(new Map());

  useEffect(() => {
    let batal = false;
    fetch('/api/sku-toko-listing?byToko=1')
      .then(r => (r.ok ? r.json() : []))
      .then((data: any[]) => {
        if (batal || !Array.isArray(data)) return;
        const map = new Map<string, ListingRingkas[]>();
        for (const d of data) {
          const list = map.get(d.skuId) || [];
          list.push({
            tokoNama: d.tokoNama || '',
            marketplace: d.marketplace || '',
            hargaReal: d.hargaReal ?? null,
            laba: d.laba ?? null,
            marginPersen: d.marginPersen ?? null,
            tayang: d.tayang !== false,
          });
          map.set(d.skuId, list);
        }
        setMpHarga(map);
      })
      .catch(() => { if (!batal) setMpHarga(new Map()); });
    return () => { batal = true; };
  }, []);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    let list = skus;
    if (q) list = list.filter(i => i.nama.toLowerCase().includes(q) || i.sku.toLowerCase().includes(q));
    if (hppFilter === 'tanpa-hpp') list = list.filter(i => !i.hargaBaru || i.hargaBaru <= 0);
    if (hppFilter === 'tanpa-hj') list = list.filter(i => !i.hargaJual || i.hargaJual <= 0);
    if (relasiFilter !== 'semua') list = list.filter(i => relasiInduk.get(i.sku)?.status === relasiFilter);
    // Filter marketplace: berdasarkan listing yang sudah di-upload.
    if (mpFilter !== 'semua') {
      list = list.filter(i => {
        const daftar = (mpHarga.get(i.id) || []).filter(l => l.tayang && (l.hargaReal || 0) > 0);
        if (mpFilter === 'mp-tanpa') return daftar.length === 0;
        if (mpFilter === 'mp-ada') return daftar.length > 0;
        if (mpFilter === 'mp-rugi') return daftar.some(l => typeof l.laba === 'number' && l.laba < 0);
        return true;
      });
    }
    // Filter tipe SKU: produksi vs biasa.
    if (tipeFilter === 'produksi') list = list.filter(i => i.skuProduksi === true);
    if (tipeFilter === 'biasa') list = list.filter(i => i.skuProduksi !== true);
    // Filter kategori (nama) — tidak peka huruf besar/kecil.
    if (kategoriFilter !== 'semua') {
      const kunci = kategoriFilter.toLowerCase();
      list = list.filter(i => (i.kategori || '').trim().toLowerCase() === kunci);
    }

    const timestamp = (i: SkuItem) => Date.parse(i.createdAt || '') || 0;
    return [...list].sort((a, b) =>
      (urutan === 'terbaru' ? timestamp(b) - timestamp(a) : 0) || a.nama.localeCompare(b.nama) || a.sku.localeCompare(b.sku));
  }, [skus, search, hppFilter, relasiFilter, relasiInduk, urutan, mpFilter, mpHarga, tipeFilter, kategoriFilter]);

  // ⚠️ Jumlah SKU yang belum punya HPP (Harga Beli/Baru) — biar user/pegawai tahu harus ngelengkapi apa
  const tanpaHppCount = useMemo(() => skus.filter(s => !s.hargaBaru || s.hargaBaru <= 0).length, [skus]);
  /** Jumlah SKU produksi untuk badge ringkas di header. */
  const produksiCount = useMemo(() => skus.filter(s => s.skuProduksi === true).length, [skus]);

  // ⚡ Pagination: jangan render 4700+ baris sekaligus (penyebab lambat)
  const PAGE_SIZE = 50;
  const [page, setPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(() => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE), [filtered, safePage]);

  // ⚡ Cache hasil parse marketplace per SKU (hindari split string berulang)
  const mpCache = useMemo(() => {
    const map = new Map<string, { name: string; color: string }[]>();
    for (const item of paginated) {
      map.set(item.id, extractMarketplaces(item.statusUploadToko));
    }
    return map;
  }, [paginated]);

  /** Ringkasan harga MP satu SKU: harga terendah–tertinggi + jumlah toko tayang. */
  const ringkasMp = (skuId: string) => {
    const list = (mpHarga.get(skuId) || []).filter(l => l.tayang && (l.hargaReal || 0) > 0);
    if (list.length === 0) return null;
    const harga = list.map(l => l.hargaReal as number);
    const labs = list.map(l => l.laba).filter((v): v is number => typeof v === 'number');
    return {
      jumlah: list.length,
      min: Math.min(...harga),
      max: Math.max(...harga),
      labaMin: labs.length ? Math.min(...labs) : null,
      labaMax: labs.length ? Math.max(...labs) : null,
      detail: list,
    };
  };

  /* ── Gambar SKU halaman aktif + hover popup (tidak mengubah alur klik/edit) ── */
  const [gambarMap, setGambarMap] = useState<Record<string, string>>({});
  const [hoverImg, setHoverImg] = useState<{ src: string; nama: string; x: number; y: number } | null>(null);

  useEffect(() => {
    const ids = paginated.map(p => p.sku).filter(Boolean);
    if (ids.length === 0) return;
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/sku-gambar?sku=${encodeURIComponent(ids.join(','))}`);
        if (res.ok && active) {
          const map = await res.json();
          setGambarMap(prev => {
            const next = { ...prev };
            for (const [k, v] of Object.entries(map || {})) if (v) next[k] = v as string;
            return next;
          });
        }
      } catch {}
    })();
    return () => { active = false; };
  }, [paginated]);

  const goPage = (p: number) => setPage(Math.max(1, Math.min(totalPages, p)));

  const blank = () => ({ sku: '', nama: '', grade: '', kodeSupplierVarian: '', statusEditGambar: '', statusUploadToko: '', supplier: '', kategori: '', subKategori: '', satuan: 'pcs', hargaModalLama: '', hargaBaru: '', hargaJual: '', diskonPersen: '', hargaDiskon: '', minStok: '', aktif: 1, videoKonten: false, gambarToko: '', paketBesar: false, parentSku: '', tipeStok: 'mandiri' });
  const openAdd = () => { setFotoUrl(''); setF(blank()); setFerr(''); setShowForm(true); setEditId(null); setFormTab('dasar'); hargaBaruManual.current = false; hargaDiskonManual.current = false; setFoto(''); setFotoDirty(false); };

  /**
   * Isi form + muat foto SKU dari data yang sudah kita punya di layar.
   * Dipakai form Ubah SKU (Master SKU) sendiri maupun tombol pintas "✏️ Edit Produk"
   * di daftar SKU marketplace — tidak perlu mengunduh ulang daftar gambar.
   */
  const isiForm = (i: SkuItem, tabAwal: SkuTabKey = 'dasar') => {
    setFotoUrl('');
    setF({ sku: i.sku, nama: i.nama, grade: i.grade, kodeSupplierVarian: i.kodeSupplierVarian, statusEditGambar: i.statusEditGambar, statusUploadToko: i.statusUploadToko, supplier: i.supplier, kategori: i.kategori, subKategori: i.subKategori || '', satuan: i.satuan, hargaModalLama: i.hargaModalLama ? String(i.hargaModalLama) : '', hargaBaru: String(i.hargaBaru), hargaJual: String(i.hargaJual), diskonPersen: i.diskonPersen ? String(i.diskonPersen) : '', hargaDiskon: i.hargaDiskon ? String(i.hargaDiskon) : '', minStok: String(i.minStok), aktif: i.aktif, videoKonten: !!i.videoKonten, gambarToko: i.gambarToko || '', paketBesar: !!i.paketBesar, parentSku: i.parentSku || '', tipeStok: i.tipeStok === 'share' ? 'share' : 'mandiri' });
    setFerr(''); setEditId(i.id); setShowForm(true); setFormTab(tabAwal); hargaDiskonManual.current = false;
    // Foto berasal dari peta gambar tabel; tidak ada yang perlu ditunggu.
    // Penting: status "memuat gambar" selalu dipastikan SELESAI di sini, karena
    // tombol Batal/Simpan di form disabled selama status itu menyala.
    setFoto(gambarMap[i.sku] || '');
    setFotoDirty(false);
    setGambarLoading(false);
  };

  const openEdit = async (i: SkuItem) => {
    isiForm(i);
    // Form Master SKU selalu membuka Data Dasar (perilaku lama tidak berubah).
    setFormTab('dasar');
    // Foto sudah ada di peta gambar tabel (atau memang belum ada) → tidak mengunduh.
    if (gambarMap[i.sku] !== undefined) return;
    const map = await ambilJson(`/api/sku-gambar?sku=${encodeURIComponent(i.sku)}`);
    if (map && map[i.sku]) setGambarMap(prev => ({ ...prev, [i.sku]: map[i.sku] }));
  };

  /**
   * Buka form Ubah SKU untuk satu SKU — walau SKU itu tidak sedang tampil di halaman
   * aktif (mis. SKU marketplace yang filternya lain). Bila daftar SKU belum memuat
   * SKU tersebut, identitasnya diambil dari endpoint ringan `?cek=<id>`.
   */
  const openEditById = useCallback(async (id: string, tabAwal: SkuTabKey = 'dasar'): Promise<boolean> => {
    const lokal = skus.find(x => x.id === id);
    if (lokal) { isiForm(lokal, tabAwal); return true; }
    setFerr('');
    try {
      const res = await fetch(`/api/sku-master?cek=${encodeURIComponent(id)}`);
      if (!res.ok) return false;
      const data = await res.json();
      if (!data || !data.id) return false;
      const item = data as SkuItem;
      setSkus(prev => (prev.some(x => x.id === item.id) ? prev : [item, ...prev]));
      // Form jangan sampai gagal terbuka hanya karena state lain: isiForm selalu
      // menutup status "memuat gambar".
      isiForm(item, tabAwal);
      return true;
    } catch {
      return false;
    }
  }, [skus, setSkus]);

  /** Cari SKU dari kejadian buka-form: id → kode SKU → nama. */
  const cariSkuUbah = useCallback((detail: DetailUbahSku): SkuItem | undefined => {
    const id = String(detail.id || '').trim();
    const kode = String(detail.sku || '').trim().toLowerCase();
    const nama = String(detail.nama || '').trim().toLowerCase();
    return skus.find(x => (id && x.id === id))
      || skus.find(x => kode && x.sku.toLowerCase() === kode)
      || (kode ? skus.find(x => x.sku.toLowerCase().includes(kode)) : undefined)
      || (nama && kode ? skus.find(x => x.nama.toLowerCase() === nama) : undefined);
  }, [skus]);

  /**
   * Shortcut dari komponen lain (dropdown SKU marketplace / Tombol "Edit Produk"):
   * buka form Ubah SKU langsung, tanpa harus lewat daftar Master SKU & menggeser kursor.
   */
  useEffect(() => {
    const buka = (e: Event) => {
      const detail = (e as CustomEvent<DetailUbahSku>)?.detail;
      if (!detail) return;
      const tabAwal: SkuTabKey = detail.tabForm === 'harga' || detail.tabForm === 'toko' || detail.tabForm === 'konten'
        ? detail.tabForm : 'dasar';
      const item = cariSkuUbah(detail);
      if (item) { isiForm(item, tabAwal); return; }
      const id = String(detail.id || '').trim();
      if (id) void openEditById(id, tabAwal);
    };
    window.addEventListener(EVENT_UBAH_SKU, buka);
    return () => window.removeEventListener(EVENT_UBAH_SKU, buka);
  }, [cariSkuUbah, openEditById]);


  /* ── Toggle toko di gambar_toko (pipe-separated) ── */
  const toggleTokoGambar = (label: string) => {
    const list = (f.gambarToko || '').split('|').map(s => s.trim()).filter(Boolean);
    const has = list.includes(label);
    const next = has ? list.filter(x => x !== label) : [...list, label];
    setF({ ...f, gambarToko: next.join(' | ') });
  };

  /* ── Quick action: tandai video konten dibuat/dihapus (terekam di aktivitas) ── */
  const quickToggleVideo = async (item: SkuItem) => {
    const newVal = !item.videoKonten;
    try {
      await fetch('/api/sku-master', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: item.id, videoKonten: newVal }) });
    } catch {}
    setSkus(prev => prev.map(x => x.id === item.id ? { ...x, videoKonten: newVal } : x));
    recordAktivitas([{ aksi: 'video-konten', sku: item.sku, nama: item.nama, detail: { status: newVal ? 'dibuat' : 'dihapus' } }]);
  };

  const save = async () => {
    // Jangan memblokir penyimpanan hanya karena foto masih diproses di latar.
    // (Dulu: `if (gambarLoading) return;` — tombol Simpan diam saja tanpa pesan.)
    if (!f.sku || !f.nama) { setFerr('SKU dan Nama wajib diisi.'); return; }
    setMenyimpan(true); setFerr('');
    try {
      await simpanSku();
    } catch (err: any) {
      setFerr('Gagal menyimpan ke server: ' + (err?.message || 'koneksi gagal'));
    } finally {
      setMenyimpan(false);
    }
  };

  const simpanSku = async () => {
    const hargaBaruFinal = +f.hargaBaru || +f.hargaModalLama || 0;
    const hargaModalFinal = +f.hargaModalLama || 0;
    const oldItem = editId ? skus.find(x => x.id === editId) : null;
    const pct = calcPersentase(oldItem?.hargaBaru ?? hargaModalFinal, hargaBaruFinal);

    if (f.supplier && hargaBaruFinal > 0 && (!oldItem || oldItem.hargaBaru !== hargaBaruFinal)) {
      setPurchaseHistory(prev => [{
        id: `ph-${Date.now()}`, sku: f.sku, supplier: f.supplier,
        hargaLama: oldItem?.hargaBaru || hargaModalFinal, hargaBaru: hargaBaruFinal,
        persentase: pct, tanggal: todayLocal(),
      }, ...prev]);
    }

    const oldHargaJual = oldItem ? oldItem.hargaJual : 0;

    // ── Harga Discount: validasi % lalu pakai nilai manual, atau auto-hitung dari Harga Jual ──
    const diskonP = +f.diskonPersen || 0;
    if (diskonP < 0 || diskonP > 100) { setFerr('Diskon (%) harus antara 0–100.'); return; }
    const hargaDiskonFinal = f.hargaDiskon ? +f.hargaDiskon : (diskonP > 0 ? hitungDiskon(+f.hargaJual || 0, diskonP) : 0);

    const item: Omit<SkuItem, 'id'> = {
      sku: f.sku, nama: f.nama, grade: f.grade, kodeSupplierVarian: f.kodeSupplierVarian, statusEditGambar: f.statusEditGambar, statusUploadToko: f.statusUploadToko,
      supplier: f.supplier, kategori: f.kategori, subKategori: f.subKategori, satuan: f.satuan || 'pcs', hargaModalLama: hargaModalFinal, hargaBaru: hargaBaruFinal, hargaJual: +f.hargaJual || 0,
      diskonPersen: diskonP, hargaDiskon: hargaDiskonFinal,
      stok: oldItem?.stok ?? 0, minStok: +f.minStok || 0, aktif: f.aktif, perubahanHargaBeli: pct,
      videoKonten: !!f.videoKonten, gambarToko: f.gambarToko || '',
      paketBesar: !!f.paketBesar,
      parentSku: (f.parentSku || '').trim(),
      tipeStok: f.tipeStok === 'share' ? 'share' : 'mandiri',
    };

    const res = editId
      ? await fetch('/api/sku-master', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: editId, ...item }) })
      : await fetch('/api/sku-master', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(item) });
    const json = await res.json().catch(() => ({} as any));
    if (!res.ok || json?.error) {
      // Server menolak (mis. kode SKU bentrok): beri pesan jelas, form tetap terbuka
      // dan tombol Simpan kembali aktif supaya bisa diperbaiki lalu dicoba lagi.
      setFerr(json?.error || 'Gagal menyimpan ke server.');
      return;
    }

    if (editId) {
      setSkus(prev => prev.map(x => x.id === editId ? { ...x, ...item, id: editId } : x));
    } else {
      const newItem = json?.item || { ...item, id: `tmp-${Date.now()}` };
      setSkus(prev => [newItem, ...prev.filter(x => x.sku !== newItem.sku)]);
      setPage(1);
    }

    // Simpan foto kalau berubah — dibatasi waktunya; kegagalan foto tidak boleh
    // menahan penutupan form (data SKU sudah tersimpan di langkah sebelumnya).
    if (fotoDirty) {
      try {
        const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const t = ctl ? setTimeout(() => ctl.abort(), 20000) : null;
        try {
          await fetch('/api/sku-gambar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sku: f.sku, gambar: foto }), signal: ctl?.signal });
        } finally {
          if (t) clearTimeout(t);
        }
      } catch {}
    }

    setShowForm(false);

    // ── Rekam aktivitas user (untuk KPI) ──
    recordAktivitas([{
      aksi: editId ? 'ubah' : 'tambah',
      sku: f.sku, nama: f.nama,
      detail: editId ? {
        sebelum: { hargaModalLama: oldItem?.hargaModalLama ?? 0, hargaBaru: oldItem?.hargaBaru ?? 0, hargaJual: oldItem?.hargaJual ?? 0, hargaDiskon: oldItem?.hargaDiskon ?? 0 },
        sesudah: { hargaModalLama: hargaModalFinal, hargaBaru: hargaBaruFinal, hargaJual: +f.hargaJual || 0, hargaDiskon: hargaDiskonFinal },
      } : { hargaBaru: hargaBaruFinal, hargaJual: +f.hargaJual || 0, hargaDiskon: hargaDiskonFinal },
    }]);

    // ── Rekam aktivitas konten: update gambar per toko & video konten ──
    const tokoSebelum = new Set((oldItem?.gambarToko || '').split('|').map(s => s.trim()).filter(Boolean));
    const tokoSesudah = new Set((f.gambarToko || '').split('|').map(s => s.trim()).filter(Boolean));
    const tokoBaru = Array.from(tokoSesudah).filter(t => !tokoSebelum.has(t));
    if (tokoBaru.length > 0) {
      recordAktivitas(tokoBaru.map(t => {
        const [marketplace, namaToko] = t.split('—').map(x => x.trim());
        return { aksi: 'update-gambar', sku: f.sku, nama: f.nama, detail: { marketplace: marketplace || '', toko: namaToko || t } };
      }));
    }
    if (!oldItem?.videoKonten && f.videoKonten) {
      recordAktivitas([{ aksi: 'video-konten', sku: f.sku, nama: f.nama, detail: { status: 'dibuat' } }]);
    }

    if (typeof window !== 'undefined') {
      const newHargaJual = +f.hargaJual || 0;
      window.dispatchEvent(new CustomEvent('sku-saved', { detail: { sku: f.sku, oldHargaJual, newHargaJual } }));
      try {
        const queue = JSON.parse(localStorage.getItem('mma_pending_task_skus') || '[]');
        const existingIdx = queue.findIndex((q: any) => (typeof q === 'string' ? q : q.sku) === f.sku);
        if (existingIdx >= 0) queue[existingIdx] = { sku: f.sku, oldHargaJual, newHargaJual };
        else queue.push({ sku: f.sku, oldHargaJual, newHargaJual });
        localStorage.setItem('mma_pending_task_skus', JSON.stringify(queue));
      } catch {}
    }
  };

  const del = async () => {
    if (!deleteId) return;
    const item = skus.find(x => x.id === deleteId);
    try { await fetch(`/api/sku-master?id=${encodeURIComponent(deleteId)}`, { method: 'DELETE' }); } catch {}
    setSkus(prev => prev.filter(x => x.id !== deleteId));
    setDeleteId(null);

    // ── Rekam aktivitas hapus (untuk KPI) ──
    recordAktivitas([{ aksi: 'hapus', sku: item?.sku, nama: item?.nama, detail: { hargaBaru: item?.hargaBaru ?? 0, hargaJual: item?.hargaJual ?? 0 } }]);
  };

  const [upsertMode, setUpsertMode] = useState<'insert' | 'upsert'>('upsert');

  const downloadAllSku = () => {
    if (!skus.length) return;
    setFerr('');
    try {
      XLSX.writeFile(buildSkuWorkbook(skus), `Master-SKU-${new Date().toISOString().slice(0, 10)}.xlsx`, { compression: true });
    } catch {
      setFerr('Gagal mengunduh Master SKU. Silakan coba lagi.');
    }
  };

  const uploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    setUploading(true); setFerr('');
    const ext = file.name.split('.').pop()?.toLowerCase();

    const parseRow = (row: string[]): Omit<SkuItem, 'id'> | null => {
      if (row.length < 12) return null;
      const sku = String(row[0] ?? '').trim(); if (!sku) return null;
      return {
        sku,
        nama: String(row[1] ?? '').trim(),
        grade: String(row[2] ?? '').trim(),
        kodeSupplierVarian: String(row[3] ?? '').trim(),
        statusEditGambar: String(row[4] ?? '').trim(),
        statusUploadToko: String(row[5] ?? '').trim(),
        supplier: String(row[6] ?? '').trim(),
        kategori: String(row[7] ?? '').trim(),
        // Kolom Sub Kategori disisipkan setelah Kategori. File lama (tanpa kolom
        // ini) tetap terbaca: kolomnya kosong dan sisa kolom bergeser 1.
        subKategori: String(row[8] ?? '').trim(),
        satuan: String(row[9] ?? '').trim() || 'pcs',
        hargaModalLama: +String(row[10] ?? '').replace(/[^0-9.-]/g, '') || 0,
        hargaBaru: +String(row[11] ?? '').replace(/[^0-9.-]/g, '') || 0,
        hargaJual: +String(row[12] ?? '').replace(/[^0-9.-]/g, '') || 0,
        diskonPersen: +String(row[13] ?? '').replace(/[^0-9.-]/g, '') || 0,
        hargaDiskon: +String(row[14] ?? '').replace(/[^0-9.-]/g, '') || 0,
        stok: +String(row[15] ?? '').replace(/[^0-9.-]/g, '') || 0,
        minStok: +String(row[16] ?? '').replace(/[^0-9.-]/g, '') || 0,
        aktif: +String(row[17] ?? '1').replace(/[^0-9]/g, '') || 1,
        perubahanHargaBeli: String(row[18] ?? '').trim(),
        videoKonten: false,
        gambarToko: '',
        paketBesar: false,
        parentSku: deteksiParentSku(sku) || '',
        tipeStok: 'mandiri',
      };
    };

    const processRows = async (rows: string[][]) => {
      if (rows.length < 2) { setFerr('File butuh minimal 1 header + 1 data.'); setUploading(false); return; }
      const incoming: Omit<SkuItem, 'id'>[] = [];
      for (let i = 1; i < rows.length; i++) {
        const item = parseRow(rows[i]); if (item) incoming.push(item);
      }
      if (incoming.length === 0) { setFerr('Tidak ada data valid di file.'); setUploading(false); return; }

      let inserted = 0, updated = 0, skipped = 0;

      if (upsertMode === 'insert') {
        const existingSkus = new Set(skus.map(p => p.sku));
        const newOnly = incoming.filter(it => !existingSkus.has(it.sku));
        if (newOnly.length > 0) {
          try {
            const res = await fetch('/api/sku-master', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(newOnly) });
            const json = await res.json();
            if (!res.ok || json.error) { setFerr('Upload gagal: ' + (json.error || 'error server')); setUploading(false); return; }
            if (json.items) setSkus(prev => [...json.items, ...prev]);
          } catch (err: any) {
            setFerr('Upload gagal: ' + (err?.message || 'koneksi gagal')); setUploading(false); return;
          }
        }
        inserted = newOnly.length;
        skipped = incoming.length - newOnly.length;
      } else {
        try {
          const res = await fetch('/api/sku-master', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(incoming) });
          const json = await res.json();
          if (!res.ok || json.error) { setFerr('Upload gagal: ' + (json.error || 'error server')); setUploading(false); return; }
          if (json.items) {
            const map = new Map(skus.map(p => [p.sku, p]));
            for (const it of json.items) map.set(it.sku, it);
            setSkus(Array.from(map.values()));
          }
        } catch (err: any) {
          setFerr('Upload gagal: ' + (err?.message || 'koneksi gagal')); setUploading(false); return;
        }
        const existingSkus = new Set(skus.map(p => p.sku));
        inserted = incoming.filter(it => !existingSkus.has(it.sku)).length;
        updated = incoming.filter(it => existingSkus.has(it.sku)).length;
      }

      // ── Rekam aktivitas upload (untuk KPI) ──
      if (inserted > 0) setPage(1);
      recordAktivitas([{ aksi: 'upload', sku: '', nama: '', detail: { fileName: file.name, mode: upsertMode, inserted, updated, skipped } }]);

      if (typeof window !== 'undefined') {
        try {
          const queue = JSON.parse(localStorage.getItem('mma_pending_task_skus') || '[]');
          for (const item of incoming) {
            window.dispatchEvent(new CustomEvent('sku-saved', { detail: { sku: item.sku, oldHargaJual: 0, newHargaJual: item.hargaJual } }));
            const existingIdx = queue.findIndex((q: any) => (typeof q === 'string' ? q : q.sku) === item.sku);
            if (existingIdx >= 0) queue[existingIdx] = { sku: item.sku, oldHargaJual: 0, newHargaJual: item.hargaJual };
            else queue.push({ sku: item.sku, oldHargaJual: 0, newHargaJual: item.hargaJual });
          }
          localStorage.setItem('mma_pending_task_skus', JSON.stringify(queue));
        } catch {}
      }

      const parts: string[] = [];
      if (updated > 0) parts.push(`${updated} diupdate`);
      if (inserted > 0) parts.push(`${inserted} baru`);
      if (skipped > 0) parts.push(`${skipped} dilewati (sudah ada)`);
      setFerr('');
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
      alert(`✅ Upload selesai: ${parts.join(', ')}. Total ${incoming.length} baris diproses.`);
    };

    if (ext === 'csv') {
      const r = new FileReader();
      r.onload = ev => {
        const txt = ev.target?.result as string;
        const rows = txt.split('\n').filter(l => l.trim()).map(l => l.split(',').map(c => c.trim().replace(/"/g, '')));
        processRows(rows);
      };
      r.onerror = () => { setFerr('Gagal membaca file CSV.'); setUploading(false); };
      r.readAsText(file);
    } else {
      const r = new FileReader();
      r.onload = ev => {
        try {
          const data = new Uint8Array(ev.target?.result as ArrayBuffer);
          const wb = XLSX.read(data, { type: 'array' });
          const sheet = wb.Sheets[wb.SheetNames[0]];
          const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 });
          processRows(rows.map(row => row.map(c => String(c ?? ''))));
        } catch { setFerr('Gagal membaca file Excel. Pastikan format .xlsx atau .xls.'); setUploading(false); }
      };
      r.onerror = () => { setFerr('Gagal membaca file.'); setUploading(false); };
      r.readAsArrayBuffer(file);
    }
  };

  const detailItem = detailId ? skus.find(x => x.id === detailId) : null;
  /** SKU yang sedang diubah di form (dipakai penanda produksi + panel komponen). */
  const editRow = editId ? skus.find(x => x.id === editId) || null : null;

  /**
   * Urutan halaman SKU yang sedang tampil — sumber navigasi cepat ◀ ▶ di form Ubah SKU.
   * Jadi untuk memperbaiki produk berurutan cukup mundur/maju, tanpa menutup form,
   * kembali ke daftar, lalu mencari SKU berikutnya.
   */
  const urutEdit = useMemo(() => {
    const i = editId ? paginated.findIndex(x => x.id === editId) : -1;
    return { posisi: i, total: paginated.length, sebelum: i > 0 ? paginated[i - 1] : null, sesudah: i >= 0 && i < paginated.length - 1 ? paginated[i + 1] : null };
  }, [paginated, editId]);

  /** Pindah ke SKU tetangga di daftar tanpa menutup form Ubah SKU. */
  const pindahEdit = (target: SkuItem | null) => { if (target) openEdit(target); };

  /**
   * Shortcut keyboard saat form Ubah SKU terbuka: **Alt + ← / Alt + →** pindah ke
   * produk sebelumnya/berikutnya. Dipakai Alt (bukan tombol panah biasa) supaya
   * pengetikan di dalam input — pindah kursor teks — tetap berjalan normal.
   */
  useEffect(() => {
    if (!showForm || !editId) return;
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); pindahEdit(urutEdit.sebelum); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); pindahEdit(urutEdit.sesudah); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showForm, editId, urutEdit.sebelum, urutEdit.sesudah]);

  return (
    <div>
      <div className="mb-1 h-1 w-16 rounded-full bg-gradient-to-r from-brand-500 to-brand-300" />
      <SkuHppAlertPanel />
      <SkuMpTidakCocokPanel />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-lg font-bold text-slate-800 sm:text-xl">📦 Master SKU</h2>
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
            <span>{filtered.length} dari {skus.length} SKU</span>
            {tanpaHppCount > 0 && <span className="inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-700">⚠️ {tanpaHppCount} tanpa HPP</span>}
            {produksiCount > 0 && (
              <button
                type="button"
                onClick={() => { setTipeFilter(tipeFilter === 'produksi' ? 'semua' : 'produksi'); setPage(1); }}
                className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold transition ${tipeFilter === 'produksi' ? 'bg-violet-600 text-white' : 'bg-violet-100 text-violet-700 hover:bg-violet-200'}`}
                title={tipeFilter === 'produksi' ? 'Tampilkan semua tipe SKU' : 'Tampilkan hanya SKU produksi'}
              >
                🔧 {produksiCount} SKU produksi
              </button>
            )}
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          <input type="text" value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} placeholder="🔍 Cari SKU / Nama..." className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none sm:max-w-[180px]" />
          <select aria-label="Filter kategori" value={kategoriFilter} onChange={e => { setKategoriFilter(e.target.value); setPage(1); }} className="rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-600 focus:border-brand-500 focus:outline-none" title="Filter berdasarkan Kategori">
            <option value="semua">Semua Kategori</option>
            {kategoriFilterOptions.map(k => <option key={k} value={k}>{k}</option>)}
          </select>
          <select aria-label="Urutan SKU" value={urutan} onChange={e => { setUrutan(e.target.value); setPage(1); }} className="rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-600">
            <option value="terbaru">Terbaru ditambahkan</option>
            <option value="nama">Nama A-Z</option>
          </select>
          <select aria-label="Filter relasi SKU" value={relasiFilter} onChange={e => { setRelasiFilter(e.target.value); setPage(1); }} className="rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-600">
            <option value="semua">Semua Relasi SKU</option>
            <option value="induk">SKU Induk</option>
            <option value="varian">Varian (ikut stok induk)</option>
            <option value="mandiri">SKU Mandiri</option>
          </select>
          <select aria-label="Filter data marketplace" value={mpFilter} onChange={e => { setMpFilter(e.target.value as typeof mpFilter); setPage(1); }} className="rounded-xl border border-violet-200 bg-white px-2 py-1.5 text-xs font-semibold text-violet-700 focus:border-violet-500 focus:outline-none" title="Filter berdasarkan upload produk marketplace">
            <option value="semua">Semua Data MP</option>
            <option value="mp-ada">💜 Ada di Marketplace</option>
            <option value="mp-tanpa">⬜ Belum ada di Marketplace</option>
            <option value="mp-rugi">🔴 Laba MP Rugi</option>
          </select>
          <select aria-label="Filter tipe SKU" value={tipeFilter} onChange={e => { setTipeFilter(e.target.value as typeof tipeFilter); setPage(1); }} className="rounded-xl border border-amber-200 bg-white px-2 py-1.5 text-xs font-semibold text-amber-700 focus:border-amber-500 focus:outline-none" title="Filter berdasarkan tipe SKU">
            <option value="semua">Semua Tipe SKU</option>
            <option value="produksi">🔧 SKU Produksi</option>
            <option value="biasa">📦 SKU Biasa</option>
          </select>
          <select value={hppFilter} onChange={e => { setHppFilter(e.target.value as 'semua' | 'tanpa-hpp' | 'tanpa-hj'); setPage(1); }} className="rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-600 focus:border-brand-500 focus:outline-none" title="Filter Harga">
            <option value="semua">Semua Harga</option>
            <option value="tanpa-hpp">⚠️ Tanpa HPP (Harga Beli)</option>
            <option value="tanpa-hj">💰 Tanpa Harga Jual</option>
          </select>
          <button onClick={openAdd} className="rounded-xl bg-brand-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-700">+ Tambah</button>
          <button type="button" onClick={downloadAllSku} disabled={!skus.length} className="rounded-xl border border-emerald-200 bg-white px-3 py-1.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50">Download Semua SKU (Excel)</button>
          <select value={upsertMode} onChange={e => setUpsertMode(e.target.value as 'insert' | 'upsert')} className="rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-600 focus:border-brand-500 focus:outline-none" title="Mode Upload">
            <option value="upsert">🔄 Upsert</option>
            <option value="insert">➕ Insert Only</option>
          </select>
          <label className={`cursor-pointer rounded-xl px-3 py-1.5 text-sm font-semibold text-white transition ${uploading ? 'bg-slate-400' : 'bg-emerald-500 hover:bg-emerald-600'}`}>{uploading ? '⏳ Memproses...' : '📥 Upload Excel'}<input ref={fileRef} type="file" accept=".csv,.xlsx,.xls" onChange={uploadFile} className="hidden" disabled={uploading} /></label>
        </div>
      </div>
      {ferr && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{ferr}</p>}

      {/* ── Form modal (lebih lebar, header + footer tetap, isi bisa digulir) ── */}
      {showForm && (<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"><div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
        <div className="shrink-0 border-b border-slate-100 px-6 pb-3 pt-5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-lg font-bold text-slate-800">{editId ? '✏️ Ubah SKU' : '➕ Tambah SKU'}</p>
              {editId && urutEdit.posisi >= 0 && (
                <p className="mt-0.5 truncate font-mono text-[11px] text-slate-400" title={`${f.sku} — ${f.nama}`}>
                  {f.sku}{urutEdit.total > 1 ? <span className="ml-1 font-sans">({urutEdit.posisi + 1}/{urutEdit.total} di halaman ini)</span> : null}
                </p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {/* Shortcut ◀ ▶: pindah produk tanpa menutup form (Alt+← / Alt+→ juga bisa). */}
              {editId && (
                <>
                  <button type="button" onClick={() => pindahEdit(urutEdit.sebelum)} disabled={!urutEdit.sebelum}
                    title={urutEdit.sebelum ? `SKU sebelumnya: ${urutEdit.sebelum.sku} (Alt+←)` : 'Sudah SKU pertama di halaman ini'} aria-label="SKU sebelumnya"
                    className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-bold text-slate-600 hover:border-brand-300 hover:text-brand-700 disabled:opacity-30">◀</button>
                  <button type="button" onClick={() => pindahEdit(urutEdit.sesudah)} disabled={!urutEdit.sesudah}
                    title={urutEdit.sesudah ? `SKU berikutnya: ${urutEdit.sesudah.sku} (Alt+→)` : 'Sudah SKU terakhir di halaman ini'} aria-label="SKU berikutnya"
                    className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-bold text-slate-600 hover:border-brand-300 hover:text-brand-700 disabled:opacity-30">▶</button>
                </>
              )}
              <button type="button" onClick={() => setShowForm(false)} aria-label="Tutup form SKU" className="text-xl leading-none text-slate-400 hover:text-slate-600">✕</button>
            </div>
          </div>

          {/* ── Navigasi tab form SKU ── */}
          <nav role="tablist" aria-label="Bagian form SKU" className="mt-3 flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
            {([
              ['dasar', '📦 Data Dasar'],
              ['harga', '💰 Harga'],
              ['toko', '🏪 Toko MP'],
              ['konten', '🖼️ Konten'],
            ] as [SkuTabKey, string][]).map(([key, label]) => (
              <button key={key} type="button" role="tab" aria-selected={formTab === key} onClick={() => setFormTab(key)}
                className={`flex-1 shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${formTab === key ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
                {label}
              </button>
            ))}
          </nav>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
        {/* Penanda SKU produksi (latar hitam, tulisan putih) — hanya untuk SKU rakitan */}
        {editRow?.skuProduksi === true && (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2">
            <LabelSkuProduksi hpp={editRow.hppProduksi} className="bg-white/15" />
            <span className="text-[11px] font-semibold text-white/90">Produk rakitan — bahan &amp; biaya jasa dihitung jadi HPP.</span>
            {editRow.hppProduksi ? <span className="ml-auto text-[11px] font-bold text-white">HPP {rupiah(editRow.hppProduksi)}</span> : null}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          {/* ══ TAB: DATA DASAR ══ */}
          {formTab === 'dasar' && <>
          <label className="flex flex-col gap-1"><span className="text-xs font-semibold text-slate-600">SKU *</span><input value={f.sku} onChange={e => setF({ ...f, sku: e.target.value })} className="rounded-xl border px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none" /></label>
          <label className="flex flex-col gap-1"><span className="text-xs font-semibold text-slate-600">Grade</span><input value={f.grade} onChange={e => setF({ ...f, grade: e.target.value })} className="rounded-xl border px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none" /></label>
          <label className="flex flex-col gap-1 col-span-2"><span className="text-xs font-semibold text-slate-600">Nama *</span><input value={f.nama} onChange={e => setF({ ...f, nama: e.target.value })} className="rounded-xl border px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none" /></label>

          {/* ── Foto SKU: auto compress + background dihapus ── */}
          <div className="col-span-2 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/60 p-3">
            <p className="text-xs font-semibold text-slate-600 mb-2">🖼️ Foto SKU <span className="font-normal text-[10px] text-slate-400">(otomatis kecil + background dihapus)</span></p>
            <div className="flex items-center gap-3">
              <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white flex items-center justify-center">
                {gambarLoading ? <span className="text-xs text-slate-400">⏳ Proses...</span>
                  : foto ? <img src={foto} alt="foto SKU" className="h-full w-full object-contain" />
                  : <span className="text-3xl text-slate-300">📦</span>}
              </div>
              <div className="flex flex-col gap-2">
                <label className={`cursor-pointer rounded-xl px-3 py-1.5 text-xs font-semibold text-white transition ${gambarLoading ? 'bg-slate-300' : 'bg-brand-500 hover:bg-brand-700'}`}>
                  {foto ? '🔄 Ganti Foto' : '📷 Upload Foto'}
                  <input type="file" accept="image/*" onChange={onPilihGambar} className="hidden" disabled={gambarLoading} />
                </label>
                {foto && (
                  <button type="button" disabled={gambarLoading} onClick={() => { setFoto(''); setFotoDirty(true); }} className="rounded-xl bg-red-100 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-200">🗑 Hapus Foto</button>
                )}
                <p className="text-[10px] text-slate-400">Background dihapus otomatis (AI). Kalau gagal, foto tetap dipakai apa adanya.</p>
              </div>
            </div>
            <label className="mt-3 block text-xs font-semibold text-slate-600" htmlFor="sku-foto-url">URL Gambar Marketplace</label>
            <div className="mt-1 flex flex-wrap gap-2">
              <input id="sku-foto-url" type="url" value={fotoUrl} onChange={e => setFotoUrl(e.target.value)} placeholder="https://..." disabled={gambarLoading} className="min-w-0 flex-1 rounded-xl border px-3 py-2 text-sm" />
              <button type="button" onClick={ambilFotoUrl} disabled={gambarLoading || !fotoUrl.trim()} className="rounded-xl bg-brand-500 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Ambil Foto</button>
            </div>
            <p className="mt-1 text-xs text-slate-500">Tempel alamat file gambar, bukan link halaman produk. Jika diblokir, gunakan Upload Foto.</p>
          </div>
          <PilihKategori
            label="Kategori"
            value={f.kategori}
            opsi={opsiKategoriTersedia}
            onChange={v => setF(prev => ({
              ...prev,
              kategori: v,
              // Ganti kategori → sub kategori ikut dikosongkan agar tetap konsisten.
              subKategori: (prev.kategori || '').trim().toLowerCase() === v.trim().toLowerCase() ? prev.subKategori : '',
            }))}
          />
          <PilihKategori
            label="Sub Kategori"
            value={f.subKategori}
            kategori={f.kategori}
            opsi={opsiSubTersedia}
            placeholder={f.kategori ? '— Pilih —' : '— Pilih kategori dulu —'}
            onChange={v => setF(prev => {
              const following = v ? kategoriDariSub(kategoriDaftar, v) : '';
              return {
                ...prev,
                subKategori: v,
                // Sub kategori yang dikenal otomatis mengisi kategorinya bila masih kosong.
                kategori: prev.kategori || following,
              };
            })}
          />
          <label className="flex flex-col gap-1"><span className="text-xs font-semibold text-slate-600">Satuan</span><input value={f.satuan} onChange={e => setF({ ...f, satuan: e.target.value })} className="rounded-xl border px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none" /></label>
          <label className="flex flex-col gap-1"><span className="text-xs font-semibold text-slate-600">Supplier</span><input value={f.supplier} onChange={e => setF({ ...f, supplier: e.target.value })} className="rounded-xl border px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none" /></label>
          <label className="flex flex-col gap-1"><span className="text-xs font-semibold text-slate-600">Kode Supplier Varian</span><input value={f.kodeSupplierVarian} onChange={e => setF({ ...f, kodeSupplierVarian: e.target.value })} className="rounded-xl border px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none" /></label>
          <label className="flex flex-col gap-1"><span className="text-xs font-semibold text-slate-600">Harga Modal Lama</span><input type="number" value={f.hargaModalLama} onChange={e => setHargaModalLama(e.target.value)} placeholder="Kosong = belum upload" className="rounded-xl border px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none" /></label>
          <label className="flex flex-col gap-1"><span className="text-xs font-semibold text-slate-600">Harga Baru (Beli) {!hargaBaruManual.current && f.hargaModalLama && f.hargaBaru === f.hargaModalLama && <span className="text-amber-500 text-[10px]">↳ auto dari Modal</span>}{f.hargaModalLama && f.hargaBaru && +f.hargaModalLama > 0 && +f.hargaBaru !== +f.hargaModalLama && <span className={`text-[10px] ml-1 font-bold ${+f.hargaBaru > +f.hargaModalLama ? 'text-red-500' : 'text-emerald-500'}`}>Δ {calcPersentase(+f.hargaModalLama, +f.hargaBaru)}</span>}</span><input type="number" value={f.hargaBaru} onChange={e => setHargaBaru(e.target.value)} className="rounded-xl border px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none" /></label>

          {/* ── Komponen & bahan SKU produksi (hanya-baca) ── */}
          {editId && editRow?.skuProduksi === true && (
            <div className="col-span-2">
              <PanelKomponenProduksi
                skuOlahanId={editId}
                hppCadangan={editRow.hppProduksi}
                catatan={(
                  <button type="button" onClick={() => { setShowForm(false); bukaTabProduksi(); }}
                    className="w-full rounded-lg bg-black px-2 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800">
                    🔧 Ubah komponen &amp; jasa di tab SKU Produksi →
                  </button>
                )}
              />
            </div>
          )}

          </>}

          {/* ══ TAB: HARGA ══ */}
          {formTab === 'harga' && <>
          {/* ── Kalkulator Harga Jual ── */}
          <div className="col-span-2 rounded-xl border-2 border-dashed border-amber-300 bg-amber-50/50 p-3">
            <button type="button" onClick={() => setShowCalc(!showCalc)} className="flex w-full items-center justify-between text-left">
              <span className="text-xs font-bold text-amber-700">🧮 Kalkulator Harga Jual</span>
              <span className="text-xs text-amber-500">{showCalc ? '▲ Sembunyikan' : '▼ Buka'}</span>
            </button>
            {showCalc && <div className="mt-3 grid grid-cols-4 gap-2">
              <p className="col-span-4 rounded-lg bg-amber-100/70 p-2 text-[11px] text-amber-900">Basis kalkulator: <strong>markup = laba bersih ÷ harga beli (HPP)</strong>. Laba dihitung setelah potongan marketplace dan biaya tetap. Persentasenya berbeda dari margin pada tab Toko MP.</p>
              <label className="flex flex-col gap-1"><span className="text-[11px] font-semibold text-slate-500">Potongan Marketplace (%)</span><input type="number" step="0.1" value={calc.potonganMarketplace} onChange={e => setCalc({ ...calc, potonganMarketplace: e.target.value })} placeholder="cth: 10" className="rounded-lg border border-amber-200 bg-white px-2 py-1 text-xs focus:border-brand-500 focus:outline-none" /></label>
              <label className="flex flex-col gap-1"><span className="text-[11px] font-semibold text-slate-500">Biaya Tetap (Rp)</span><input type="number" value={calc.biayaTetap} onChange={e => setCalc({ ...calc, biayaTetap: e.target.value })} className="rounded-lg border border-amber-200 bg-white px-2 py-1 text-xs focus:border-brand-500 focus:outline-none" /></label>
              <label className="flex flex-col gap-1"><span className="text-[11px] font-semibold text-slate-500">Target laba / HPP (markup %)</span><input type="number" step="0.1" value={calc.ekspetasiKeuntungan} onChange={e => setCalc({ ...calc, ekspetasiKeuntungan: e.target.value })} placeholder="cth: 30" className="rounded-lg border border-amber-200 bg-white px-2 py-1 text-xs focus:border-brand-500 focus:outline-none" /></label>
              <label className="flex flex-col gap-1"><span className="text-[11px] font-semibold text-slate-500">Diskon (%)</span><input type="number" step="0.1" value={calc.diskon} onChange={e => setCalc({ ...calc, diskon: e.target.value })} placeholder="cth: 20" className="rounded-lg border border-amber-200 bg-white px-2 py-1 text-xs focus:border-brand-500 focus:outline-none" /></label>
              <div className="col-span-4 flex items-end gap-2">
                <button type="button" onClick={hitungHargaJual} className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-600">🪄 Hitung Harga Jual</button>
                {hasilCalc && <span className="text-xs text-slate-400">Hasil: <strong className="text-brand-600">Rp {hasilCalc.hj.toLocaleString('id-ID')}</strong></span>}
              </div>
              {hasilCalc && (+calc.diskon || 0) > 0 && (
                <div className="col-span-4 space-y-1 rounded-lg border border-emerald-200 bg-white p-2 text-[11px] leading-relaxed">
                  <p className="font-semibold text-emerald-700">✅ Harga Jual dinaikkan: Rp {hasilCalc.hj.toLocaleString('id-ID')} → setelah diskon {+calc.diskon}% pembeli bayar <strong>Rp {hasilCalc.hargaDiskon.toLocaleString('id-ID')}</strong>, laba terhadap HPP tetap ±{+calc.ekspetasiKeuntungan || 0}%.</p>
                  <p className="text-slate-500">⚠️ Kalau Harga Jual <strong>tidak</strong> dinaikkan (tetap Rp {hasilCalc.baseHj.toLocaleString('id-ID')}) lalu dikasih diskon {+calc.diskon}%, laba terhadap HPP turun jadi <strong className={hasilCalc.profitTurun < 0 ? 'text-red-500' : 'text-amber-600'}>{hasilCalc.profitTurun}%</strong>.</p>
                </div>
              )}
              <div className="col-span-4 text-[10px] text-slate-400 leading-relaxed">{+calc.diskon > 0 ? 'Rumus dengan diskon: HJ = (Harga Baru × (1 + Keuntungan%) + Biaya Tetap) ÷ ((1 − Potongan Marketplace%) × (1 − Diskon%))' : 'Rumus: HJ = (Harga Baru × (1 + Keuntungan%) + Biaya Tetap) ÷ (1 − Potongan Marketplace%)'}</div>
            </div>}
          </div>

          <label className="flex flex-col gap-1"><span className="text-xs font-semibold text-slate-600">Harga Jual {f.hargaJual && <span className="text-emerald-500">✓ Auto</span>}</span><input type="number" value={f.hargaJual} onChange={e => setHargaJual(e.target.value)} className="rounded-xl border px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none" /></label>
          {editId && <SkuPricingNote key={editId} id={editId} cost={+f.hargaBaru} price={+f.hargaJual} discounted={+f.hargaDiskon} discountPercent={+f.diskonPersen} />}

          <label className="flex flex-col gap-1"><span className="text-xs font-semibold text-slate-600">Diskon (%)</span><input type="number" min="0" max="100" step="0.1" value={f.diskonPersen} onChange={e => setDiskonPersen(e.target.value)} placeholder="cth: 20" className="rounded-xl border px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none" /></label>
          <label className="flex flex-col gap-1"><span className="text-xs font-semibold text-slate-600">Harga Discount {f.hargaDiskon && +f.hargaDiskon > 0 && <span className={`text-[10px] ${hargaDiskonManual.current ? 'text-slate-400' : 'text-emerald-500'}`}>{hargaDiskonManual.current ? '✏️ Manual' : `✓ Auto = Harga Jual − ${+f.diskonPersen || 0}%`}</span>}</span><input type="number" value={f.hargaDiskon} onChange={e => setHargaDiskon(e.target.value)} className="rounded-xl border border-emerald-200 px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none" /></label>
          <label className="flex flex-col gap-1"><span className="text-xs font-semibold text-slate-600">Min Stok</span><input type="number" value={f.minStok} onChange={e => setF({ ...f, minStok: e.target.value })} className="rounded-xl border px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none" /></label>
          <label className="flex flex-col gap-1"><span className="text-xs font-semibold text-slate-600">Status Edit Gambar</span><input value={f.statusEditGambar} onChange={e => setF({ ...f, statusEditGambar: e.target.value })} className="rounded-xl border px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none" /></label>

          {/* ── SKU Induk (share stok) ── */}
          <div className="col-span-2 rounded-xl border-2 border-dashed border-indigo-200 bg-indigo-50/50 p-3 space-y-2">
            <p className="text-xs font-bold text-indigo-700">🔗 SKU Induk (berbagi stok)</p>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1"><span className="text-[11px] font-semibold text-slate-500">SKU Induk</span><input value={f.parentSku} onChange={e => setF({ ...f, parentSku: e.target.value })} placeholder="Kosong = auto deteksi tanda +" className="rounded-lg border border-indigo-200 bg-white px-2 py-1 text-xs focus:border-brand-500 focus:outline-none" /></label>
              <label className="flex flex-col gap-1"><span className="text-[11px] font-semibold text-slate-500">Tipe Stok</span><select value={f.tipeStok} onChange={e => setF({ ...f, tipeStok: e.target.value })} className="rounded-lg border border-indigo-200 bg-white px-2 py-1 text-xs focus:border-brand-500 focus:outline-none"><option value="share">Share (ikut induk)</option><option value="mandiri">Mandiri (stok sendiri)</option></select></label>
            </div>
            <p className="text-[10px] text-indigo-500 leading-relaxed">Varian berbagi stok: penjualan/mutasi varian mengurangi stok <strong>SKU induk</strong>. Kalau SKU Induk dikosongkan tapi nama SKU mengandung <code>+</code>, induk otomatis = bagian sebelum <code>+</code> pertama.</p>
          </div>

          </>}

          {/* ══ TAB: TOKO MP ══ */}
          {formTab === 'toko' && <>
            <p className="col-span-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800">
              <strong>Basis margin MP:</strong> laba ÷ penerimaan setelah diskon, fee marketplace, dan biaya operasional × 100%. Laba juga memperhitungkan HPP dan pajak sesuai setelan toko. Ini berbeda dari markup kalkulator Harga yang membagi laba dengan HPP.
            </p>
            {/* Ringkasan toko tempat SKU benar-benar tayang — sumber: tabel sku_toko_listing */}
            {editId
              ? <SkuTokoTayangRingkas skuId={editId} />
              : <p className="col-span-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-center text-[11px] text-slate-400">
                  Simpan SKU terlebih dahulu untuk melihat tayang di toko marketplace.
                </p>}

            {/* Panel ubah harga/disk & tayangkan ke toko lain */}
            {editId
              ? <SkuTokoListingPanel skuId={editId} hpp={+f.hargaBaru || 0} tokoList={tokoList} />
              : null}
          </>}

          {/* ══ TAB: KONTEN ══ */}
          {formTab === 'konten' && <>
          {/* ── Konten: video + update gambar per toko marketplace (terekam di aktivitas) ── */}
          <div className="col-span-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-3">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={!!f.videoKonten} onChange={e => setF({ ...f, videoKonten: e.target.checked })} className="rounded accent-pink-500" />
              <span className="text-xs font-semibold text-slate-700">🎬 Sudah dibuatkan video konten untuk SKU ini</span>
            </label>
            <div>
              <p className="text-xs font-semibold text-slate-600 mb-2">🖼️ Update Gambar per Toko Marketplace <span className="font-normal text-[10px] text-slate-400">(klik toko yang gambarnya sudah diupdate — pekerjaan terekam)</span></p>
              {tokoList.length === 0 ? (
                <p className="text-xs text-slate-400">Belum ada data toko. Tambahkan di Data Master → Toko Marketplace.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {tokoList.map(t => {
                    const label = `${t.marketplace} — ${t.nama}`;
                    const active = (f.gambarToko || '').split('|').map(s => s.trim()).filter(Boolean).includes(label);
                    return (
                      <button key={t.id} type="button" onClick={() => toggleTokoGambar(label)}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${active ? 'bg-emerald-500 text-white' : 'bg-white text-slate-500 border border-slate-200 hover:border-emerald-300 hover:text-emerald-600'}`}>
                        {active ? '✅ ' : ''}{label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
          </>}
        </div>

        </div>

        {/* Aktif & Paket Besar + tombol simpan: selalu terlihat di bawah (isi form yang digulir) */}
        <div className="shrink-0 border-t border-slate-100 px-6 py-3">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2"><input type="checkbox" checked={f.aktif === 1} onChange={e => setF({ ...f, aktif: e.target.checked ? 1 : 0 })} className="rounded" /><span className="text-xs font-semibold text-slate-600">Aktif</span></label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={!!f.paketBesar} onChange={e => setF({ ...f, paketBesar: e.target.checked })} className="rounded accent-orange-500" /><span className="text-xs font-semibold text-orange-600">🚛 Paket Besar</span></label>
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button disabled={menyimpan} onClick={() => setShowForm(false)} className="rounded-xl bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-600 disabled:opacity-50">Batal</button>
            <button disabled={menyimpan} onClick={save} className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{menyimpan ? '⏳ Menyimpan…' : (editId ? 'Update' : 'Simpan')}</button>
          </div>
        </div>
      </div></div>)}

      {/* ── Detail modal / Preview (lebih lebar, judul & tombol tetap, isi bisa digulir) ── */}
      {detailItem && (<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" onClick={() => setDetailId(null)}><div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 px-6 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-lg font-bold text-slate-800">📋 Detail SKU</p>
            {detailItem.skuProduksi && <LabelSkuProduksi hpp={detailItem.hppProduksi} />}
            {detailItem.skuVarian && (
              <span className="inline-flex items-center gap-1 rounded-full bg-black px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white"
                title={`SKU Varian (gabungan) — HPP ${rupiah(detailItem.hppVarian || 0)}`}>
                🔗 SKU Varian
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {/* Shortcut: dari preview langsung ke form Ubah SKU (menutup preview). */}
            <button onClick={() => { const item = detailItem; setDetailId(null); void openEdit(item); }}
              title="Buka form Ubah SKU untuk produk ini"
              className="rounded-lg bg-brand-100 px-2.5 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-200">✏️ Edit</button>
            <button onClick={() => setDetailId(null)} aria-label="Tutup detail SKU" className="text-xl text-slate-400 hover:text-slate-600">✕</button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
        {gambarMap[detailItem.sku] && <img src={gambarMap[detailItem.sku]} alt={`Foto ${detailItem.nama}`} className="mx-auto mb-3 max-h-40 w-full rounded-xl object-contain" />}
        <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3 lg:grid-cols-4">
          {[['SKU', detailItem.sku], ['Nama', detailItem.nama], ['Grade', detailItem.grade], ['Kategori', detailItem.kategori], ['Sub Kategori', detailItem.subKategori || '-'], ['Satuan', detailItem.satuan], ['Supplier', detailItem.supplier || '-'], ['Kode Supplier Varian', detailItem.kodeSupplierVarian || '-'], ['Status Edit Gambar', detailItem.statusEditGambar || '-'], ['Harga Modal Lama', detailItem.hargaModalLama ? `Rp ${detailItem.hargaModalLama.toLocaleString('id-ID')}` : '⚠ Belum ada'], ['Harga Baru', `Rp ${detailItem.hargaBaru.toLocaleString('id-ID')}`], ['Harga Jual', `Rp ${detailItem.hargaJual.toLocaleString('id-ID')}`], ['Diskon', detailItem.diskonPersen ? `${detailItem.diskonPersen}%` : '-'], ['Harga Discount', detailItem.hargaDiskon > 0 ? `Rp ${detailItem.hargaDiskon.toLocaleString('id-ID')}` : '-'], ['Stok', String(detailItem.stok)], ['Min Stok', String(detailItem.minStok)], ['Aktif', detailItem.aktif === 1 ? '✅ Ya' : '❌ Tidak'], ['Perubahan Harga Beli', detailItem.perubahanHargaBeli || '-'], ['SKU Induk', detailItem.parentSku || (detailItem.sku.includes('+') ? `auto: ${detailItem.sku.split('+')[0]}` : '-')], ['Tipe Stok', detailItem.tipeStok === 'share' ? '🔗 Share' : 'Mandiri'], ['Varian (anak)', (() => { const r = relasiInduk.get(detailItem.sku); if (r?.status === 'varian') return `→ ${r.parent}`; const n = skus.filter(v => v.sku !== detailItem.sku && (v.tipeStok || 'mandiri') === 'share' && resolveSkuStok(v.sku, v.parentSku, v.tipeStok) === detailItem.sku).length; return n > 0 ? `${n} varian menginduk` : '-'; })()]].map(([label, val]) => (<div key={label} className="flex min-w-0 flex-col"><span className="text-xs text-slate-400">{label}</span><span className="truncate font-medium text-slate-800" title={val}>{val}</span></div>))}
        </div>

        {/* Komponen & bahan SKU produksi */}
        {detailItem.skuProduksi && (
          <div className="mt-3">
            <PanelKomponenProduksi skuOlahanId={detailItem.id} hppCadangan={detailItem.hppProduksi} />
          </div>
        )}
        {/* Komponen SKU Varian */}
        {detailItem.skuVarian && (
          <div className="mt-3">
            <PanelKomponenVarian skuVarianId={detailItem.id} hppCadangan={detailItem.hppVarian} />
          </div>
        )}
        <div className="mt-3"><span className="text-xs text-slate-400">🏬 Tayang di Toko Marketplace</span>
          <div className="mt-1">{(() => {
            const mp = ringkasMp(detailItem.id);
            if (!mp) return <span className="text-sm text-slate-400">Belum tayang di toko mana pun</span>;
            return (
              <div className="space-y-0.5">
                {mp.detail.map((d, i) => (
                  <div key={i} className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${d.marketplace === 'Shopee' ? 'bg-orange-100 text-orange-700' : d.marketplace === 'Lazada' ? 'bg-purple-100 text-purple-700' : d.marketplace === 'TikTok Shop' ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600'}`}>{d.marketplace}</span>
                    <span className="font-semibold text-slate-700">{d.tokoNama}</span>
                    <span className="ml-auto font-semibold text-violet-700">{rupiah(d.hargaReal)}</span>
                    {typeof d.laba === 'number' && <span className={`text-[10px] ${d.laba >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>laba {rupiah(d.laba)}</span>}
                  </div>
                ))}
              </div>
            );
          })()}
          </div>
        </div>
        {(() => {
          const mp = ringkasMp(detailItem.id);
          if (!mp) return <div className="mt-3"><span className="text-xs text-slate-400">💜 Harga MP (dari upload)</span><div className="mt-1"><span className="text-sm text-slate-400">Belum ada data — upload produk marketplace</span></div></div>;
          return (
            <div className="mt-3 rounded-xl border border-violet-200 bg-violet-50/60 p-2.5">
              <p className="text-xs font-bold text-violet-700">💜 Harga MP Existing ({mp.jumlah} toko)</p>
              <div className="mt-1.5 space-y-1">
                {mp.detail.map((d, i) => (
                  <div key={i} className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                    <span className="font-semibold text-slate-700">{d.marketplace} — {d.tokoNama}</span>
                    <span className="flex items-center gap-2">
                      <span className="font-semibold text-violet-700">Rp {(d.hargaReal || 0).toLocaleString('id-ID')}</span>
                      {typeof d.laba === 'number' && (
                        <span className={`text-[10px] font-semibold ${d.laba >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                          laba Rp {d.laba.toLocaleString('id-ID')}
                        </span>
                      )}
                      {d.marginPersen !== null && <span className="text-[10px] text-slate-400">{d.marginPersen.toFixed(1)}%</span>}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}
        <div className="mt-3"><span className="text-xs text-slate-400">🖼️ Update Gambar per Toko</span><div className="mt-1 flex flex-wrap gap-1">{(() => { const tokos = (detailItem.gambarToko || '').split('|').map(s => s.trim()).filter(Boolean); return tokos.length > 0 ? tokos.map((t, i) => <span key={i} className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700">✅ {t}</span>) : <span className="text-sm text-slate-400">-</span>; })()}</div></div>
        {detailItem.videoKonten && <div className="mt-3"><span className="text-xs text-slate-400">🎬 Video Konten</span><div className="mt-1"><span className="rounded-full bg-pink-100 px-2 py-0.5 text-xs font-semibold text-pink-700">Sudah dibuat</span></div></div>}

        {purchaseHistory.filter(h => h.sku === detailItem.sku).length > 0 && (
          <div className="mt-4 border-t pt-3">
            <p className="text-sm font-bold text-slate-700">📜 Riwayat Perubahan Harga Beli</p>
            <div className="mt-2 max-h-[200px] overflow-y-auto space-y-1">
              {purchaseHistory.filter(h => h.sku === detailItem.sku).map(h => (
                <div key={h.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
                  <div>
                    <span className="font-semibold text-slate-700">{h.supplier || 'Supplier'}</span>
                    <span className="text-slate-400 mx-1">•</span>
                    <span className="text-slate-500">{h.tanggal}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-400">Rp {h.hargaLama.toLocaleString('id-ID')} →</span>
                    <span className="font-bold text-slate-800">Rp {h.hargaBaru.toLocaleString('id-ID')}</span>
                    <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${h.persentase.startsWith('+') ? 'bg-red-100 text-red-600' : h.persentase === '0.00%' ? 'bg-slate-100 text-slate-500' : 'bg-emerald-100 text-emerald-600'}`}>{h.persentase}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-100 px-6 py-3">
          {detailItem.skuProduksi && (
            <button onClick={() => { setDetailId(null); bukaTabProduksi(); }} className="rounded-xl bg-black px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800">🔧 SKU Produksi</button>
          )}
          <button onClick={() => { const item = detailItem; setDetailId(null); void openEdit(item); }}
            className="rounded-xl bg-brand-100 px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-200">✏️ Edit Produk</button>
          <button onClick={() => setDetailId(null)} className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-semibold text-white">Tutup</button>
        </div>
      </div></div>)}

      {/* ── Tabel utama ── */}
      <SkuTableScroll>
        <table className="w-full table-fixed text-left text-xs" style={{ minWidth: '1340px' }}>
          <thead><tr className="bg-brand-50 text-[11px] uppercase text-brand-500">
            <th className="px-1.5 py-2 font-semibold w-[80px]">SKU</th>
            <th className="px-1.5 py-2 font-semibold w-[190px]">Nama</th>
            <th className="px-1.5 py-2 font-semibold w-[44px]">Gr.</th>
            <th className="px-1.5 py-2 font-semibold w-[92px]">Kategori</th>
            <th className="px-1.5 py-2 font-semibold w-[70px]">Induk</th>
            <th className="px-1.5 py-2 font-semibold w-[80px]">Harga Baru</th>
            <th className="px-1.5 py-2 font-semibold w-[80px]">Harga Jual</th>
            <th className="px-1.5 py-2 font-semibold w-[80px]">Harga Web</th>
            <th className="px-1.5 py-2 font-semibold w-[80px]">Harga Reseller</th>
            <th className="px-1.5 py-2 font-semibold w-[96px]">Harga MP</th>
            <th className="px-1.5 py-2 font-semibold w-[80px]">Laba MP</th>
            <th className="px-1.5 py-2 font-semibold w-[52px]">Diskon</th>
            <th className="px-1.5 py-2 font-semibold w-[88px]">Hrg Diskon</th>
            <th className="px-1.5 py-2 font-semibold w-[50px]">Stok</th>
            <th className="px-1.5 py-2 font-semibold w-[110px]">Upload Toko</th>
            <th className="px-1.5 py-2 font-semibold w-[56px]">Δ Harga</th>
            <th className="px-1.5 py-2 font-semibold w-[56px]">Aksi</th>
          </tr></thead>
          <tbody className="divide-y divide-slate-50 bg-white">
            {paginated.length === 0 ? <tr><td colSpan={17} className="py-10 text-center text-slate-400">{skus.length > 0 ? 'Tidak ada SKU yang cocok dengan filter ini. 🎉' : 'Tidak ada SKU. Upload file Excel atau tambah manual.'}</td></tr>
              : paginated.map((item, i) => (<tr
                key={item.id}
                className={`${i % 2 === 0 ? 'bg-white' : 'bg-slate-50/30'} ${item.stok < item.minStok ? 'border-l-4 border-l-red-400' : ''} cursor-pointer hover:bg-brand-50/50`}
                onClick={() => setDetailId(item.id)}
                onMouseEnter={e => { const src = gambarMap[item.sku]; if (src) setHoverImg({ src, nama: item.nama, x: e.clientX, y: e.clientY }); }}
                onMouseMove={e => { const src = gambarMap[item.sku]; if (src) setHoverImg({ src, nama: item.nama, x: e.clientX, y: e.clientY }); }}
                onMouseLeave={() => setHoverImg(null)}
              >
                <td className="px-1.5 py-1.5 font-mono text-[11px] text-brand-700 truncate" title={item.sku}>{item.sku}{item.skuProduksi && <span className="ml-0.5"><BadgeProduksi hpp={item.hppProduksi} ringkas /></span>}{item.skuVarian && <span className="ml-0.5"><BadgeVarian hpp={item.hppVarian} ringkas /></span>}{item.skuBundling && <span className="ml-0.5"><BadgeBundling hpp={item.hppVarian} ringkas /></span>}{gambarMap[item.sku] && <span className="ml-0.5" title="Ada foto — arahkan kursor untuk preview">📷</span>}{item.videoKonten && <span className="ml-0.5" title="Sudah ada video konten">🎬</span>}</td>
                <td className="px-1.5 py-1.5 truncate text-[11px] font-medium text-slate-800" title={item.nama}>
                  <div className="truncate">{item.nama}</div>
                  {item.skuProduksi && <BadgeProduksi hpp={item.hppProduksi} />}
                  {item.skuVarian && <BadgeVarian hpp={item.hppVarian} />}
                  {item.skuBundling && <BadgeBundling hpp={item.hppVarian} />}
                </td>
                <td className="px-1.5 py-1.5"><span className={`rounded-full px-1 py-0.5 text-[10px] font-semibold ${item.grade === 'A' ? 'bg-emerald-100 text-emerald-700' : item.grade === 'B' ? 'bg-amber-100 text-amber-700' : item.grade === 'C' ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'}`}>{item.grade || '-'}</span></td>
                <td className="px-1.5 py-1.5 text-[10px] text-slate-600 truncate" title={item.subKategori ? `${item.kategori || '-'} › ${item.subKategori}` : (item.kategori || '')}>{item.kategori ? <span className={kategoriResmiSet.has(item.kategori.trim().toLowerCase()) ? 'rounded bg-red-100 px-1 py-0.5 font-semibold text-red-700' : ''}>{item.kategori}</span> : '-'}{item.subKategori ? <span className="text-slate-400"> › {item.subKategori}</span> : null}</td>
                <td className="px-1.5 py-1.5">{(() => { const r = relasiInduk.get(item.sku); if (!r || r.status === 'mandiri') return <span className="text-slate-300">-</span>; if (r.status === 'varian') return <span className="inline-flex items-center gap-0.5 rounded-full bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700" title={`Menginduk ke SKU ${r.parent}`}>🔗 {r.parent}</span>; return <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700" title="SKU induk — punya varian yang berbagi stok">👑 Induk</span>; })()}</td>
                <td className="px-1.5 py-1.5 text-[11px] whitespace-nowrap">{item.hargaBaru > 0 ? `Rp ${item.hargaBaru.toLocaleString('id-ID')}` : <span className="rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-600">⚠ 0</span>}</td>
                <td className="px-1.5 py-1.5 text-[11px] font-semibold text-brand-700 whitespace-nowrap">Rp {item.hargaJual.toLocaleString('id-ID')}</td>
                <td className="px-1.5 py-1.5 text-[11px] font-semibold text-sky-700 whitespace-nowrap">{(() => { const w = hitungHargaWeb(item.hargaBaru, kanalSettings); return w > 0 ? `Rp ${w.toLocaleString('id-ID')}` : <span className="text-slate-300">-</span>; })()}</td>
                <td className="px-1.5 py-1.5 text-[11px] font-semibold text-emerald-700 whitespace-nowrap">{(() => { const r = hitungHargaReseller(item.hargaBaru, kanalSettings); return r > 0 ? `Rp ${r.toLocaleString('id-ID')}` : <span className="text-slate-300">-</span>; })()}</td>
                <td className="px-1.5 py-1.5 text-[11px] whitespace-nowrap">{(() => {
                  const mp = ringkasMp(item.id);
                  if (!mp) return <span className="text-slate-300" title="Belum ada upload produk marketplace">-</span>;
                  const sama = mp.min === mp.max;
                  const judul = mp.detail.map(d => `${d.marketplace} — ${d.tokoNama}: Rp ${(d.hargaReal || 0).toLocaleString('id-ID')}`).join('\n');
                  return (
                    <span className="font-semibold text-violet-700" title={judul}>
                      {sama
                        ? `Rp ${mp.min.toLocaleString('id-ID')}`
                        : `Rp ${mp.min.toLocaleString('id-ID')}–${mp.max.toLocaleString('id-ID')}`}
                      {mp.jumlah > 1 && <span className="ml-0.5 text-[9px] font-normal text-violet-400">({mp.jumlah})</span>}
                    </span>
                  );
                })()}</td>
                <td className="px-1.5 py-1.5 text-[11px] whitespace-nowrap">{(() => {
                  const mp = ringkasMp(item.id);
                  if (!mp || mp.labaMin === null) return <span className="text-slate-300">-</span>;
                  const negatif = mp.labaMin < 0;
                  const judul = mp.detail.map(d => `${d.marketplace}: laba ${typeof d.laba === 'number' ? `Rp ${d.laba.toLocaleString('id-ID')}` : '-'}`).join('\n');
                  return (
                    <span className={`font-semibold ${negatif ? 'text-red-600' : 'text-emerald-600'}`} title={judul}>
                      {mp.labaMin === mp.labaMax
                        ? `Rp ${mp.labaMin.toLocaleString('id-ID')}`
                        : `Rp ${mp.labaMin.toLocaleString('id-ID')}–${mp.labaMax!.toLocaleString('id-ID')}`}
                    </span>
                  );
                })()}</td>
                <td className="px-1.5 py-1.5 text-[11px] whitespace-nowrap">{item.diskonPersen > 0 ? <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-600">−{item.diskonPersen}%</span> : <span className="text-slate-300">-</span>}</td>
                <td className="px-1.5 py-1.5 text-[11px] font-semibold text-rose-600 whitespace-nowrap">{item.hargaDiskon > 0 ? `Rp ${item.hargaDiskon.toLocaleString('id-ID')}` : <span className="text-slate-300">-</span>}</td>
                <td className="px-1.5 py-1.5"><span className={`text-[11px] font-semibold ${item.stok < item.minStok ? 'text-red-500' : item.stok === 0 ? 'text-slate-400' : 'text-slate-700'}`}>{item.stok}{item.stok < item.minStok && ' ⚠'}</span></td>
                <td className="px-1.5 py-1.5"><div className="flex flex-wrap gap-0.5">{(() => { const mps = mpCache.get(item.id) || []; return <>{mps.slice(0, 2).map((mp, j) => <span key={j} className={`rounded-full px-1 py-0.5 text-[10px] font-semibold leading-none ${mp.color}`}>{mp.name}</span>)}{mps.length > 2 && <span className="text-[10px] text-slate-400">+{mps.length - 2}</span>}</>; })()}</div></td>
                <td className={`px-1.5 py-1.5 text-[10px] font-semibold whitespace-nowrap ${perubahanColor(item.perubahanHargaBeli)}`}>{item.perubahanHargaBeli || '-'}</td>
                <td className="px-1.5 py-1.5" onClick={e => e.stopPropagation()}><div className="flex gap-0.5"><button onClick={() => openEdit(item)} className="rounded-md bg-brand-100 px-1.5 py-1 text-[11px] font-semibold text-brand-700 hover:bg-brand-200">✏️</button><button onClick={() => quickToggleVideo(item)} title={item.videoKonten ? 'Batalkan tanda video konten' : 'Tandai video konten sudah dibuat'} className={`rounded-md px-1.5 py-1 text-[11px] font-semibold ${item.videoKonten ? 'bg-pink-100 text-pink-600 hover:bg-pink-200' : 'bg-slate-100 text-slate-500 hover:bg-pink-50 hover:text-pink-500'}`}>🎬</button><button onClick={() => setDeleteId(item.id)} className="rounded-md bg-red-100 px-1.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-200">🗑️</button></div></td>
              </tr>))}
          </tbody>
        </table>
      </SkuTableScroll>

      {/* ── Pagination ── */}
      {filtered.length > PAGE_SIZE && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-500">
            Menampilkan <strong>{((safePage - 1) * PAGE_SIZE) + 1}–{Math.min(safePage * PAGE_SIZE, filtered.length)}</strong> dari <strong>{filtered.length}</strong> SKU
          </p>
          <div className="flex items-center gap-1">
            <button onClick={() => goPage(1)} disabled={safePage === 1} className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-brand-50 disabled:opacity-40">«</button>
            <button onClick={() => goPage(safePage - 1)} disabled={safePage === 1} className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-brand-50 disabled:opacity-40">‹</button>
            <span className="px-2 py-1 text-xs font-bold text-slate-700">Hal {safePage} / {totalPages}</span>
            <button onClick={() => goPage(safePage + 1)} disabled={safePage === totalPages} className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-brand-50 disabled:opacity-40">›</button>
            <button onClick={() => goPage(totalPages)} disabled={safePage === totalPages} className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-brand-50 disabled:opacity-40">»</button>
          </div>
        </div>
      )}
      {deleteId && <ModalConfirm title="Konfirmasi Hapus" msg="Yakin hapus SKU ini?" onCancel={() => setDeleteId(null)} onConfirm={del} />}

      {/* ── Hover popup gambar SKU (mengikuti kursor, tidak mengubah alur) ── */}
      {hoverImg && (
        <div className="pointer-events-none fixed z-[100]" style={{ left: hoverImg.x + 16, top: hoverImg.y + 12 }}>
          <div className="rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl">
            <img src={hoverImg.src} alt={hoverImg.nama} className="h-44 w-44 rounded-xl bg-white object-contain" />
            <p className="mt-1.5 w-44 truncate text-center text-[10px] font-semibold text-slate-600">{hoverImg.nama}</p>
          </div>
        </div>
      )}
    </div>
  );
}
