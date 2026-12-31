'use client';
import { mergeUnion } from '@/app/lib/syncMerge';
import { PoReceiptPhotos } from './components/PoReceiptPhotos';
import { todayLocal } from '@/app/lib/dateLocal';

import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { InventoryScanner, findScannedCode } from './components/InventoryScanner';
import { BarangMasukForm, type BarangMasukEntry } from '@/app/stok-barang/components/BarangMasukForm';
import { BarangKeluarForm, type BarangKeluarEntry } from '@/app/stok-barang/components/BarangKeluarForm';
import { DenahRakTab } from '@/app/stok-barang/components/DenahRakTab';
import { useSkus, type SkuItem } from '@/app/context/SkuContext';
import { resolveSkuStok } from '@/app/lib/skuParent';

type Tab = 'opname' | 'masuk' | 'keluar' | 'cek-stok' | 'riwayat' | 'po-check' | 'denah';

const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: 'opname', label: 'Stok Opname', icon: '🔍' },
  { key: 'masuk', label: 'Barang Masuk', icon: '📥' },
  { key: 'keluar', label: 'Barang Keluar', icon: '📤' },
  { key: 'cek-stok', label: 'Cek Stok', icon: '📋' },
  { key: 'riwayat', label: 'Riwayat Mutasi', icon: '🕐' },
  { key: 'po-check', label: 'PO Checklist', icon: '✅' },
  { key: 'denah', label: 'Denah Rak', icon: '🗄️' },
];

export default function StokBarangPage() {
  const [tab, setTab] = useState<Tab>('opname');

  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
      {/* Header */}
      <header className="rounded-3xl bg-gradient-to-br from-brand-700 via-brand-500 to-brand-300 p-5 text-white shadow-lg sm:p-7">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-100 sm:text-sm">
          Inventory
        </p>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Inventory</h1>
        <p className="mt-1 text-sm text-brand-100 sm:text-base">
          Stok opname, barang masuk/keluar, cek stok, riwayat mutasi & checklist PO.
        </p>
      </header>

      {/* Tab Navigation */}
      <nav className="flex gap-1 overflow-x-auto rounded-2xl bg-white p-1 shadow-sm" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition sm:px-5 sm:text-sm ${
              tab === t.key
                ? 'bg-brand-500 text-white shadow'
                : 'text-slate-600 hover:bg-brand-50 hover:text-brand-700'
            }`}
          >
            <span className="text-base sm:text-lg">{t.icon}</span>
            <span className="hidden sm:inline">{t.label}</span>
          </button>
        ))}
      </nav>

      {/* Tab Content */}
      <section className="card-blue">
        {tab === 'opname' && <StokOpname />}
        {tab === 'masuk' && <BarangMasuk />}
        {tab === 'keluar' && <BarangKeluar />}
        {tab === 'cek-stok' && <CekStok />}
        {tab === 'riwayat' && <RiwayatMutasi />}        {tab==='po-check' && <PoChecklist />}        {tab==='denah' && <DenahRakTab />}      </section>
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* Sub-komponen per tab                                              */
/* ------------------------------------------------------------------ */

/* ── Stok Opname: hitung fisik vs sistem, scan barcode (kamera + hardware scanner) + input manual ── */
const OPNAME_STORAGE = 'mma_opname_session';

interface OpnameItem {
  id: string; nama: string; kategori: string; stok: number; stokMin: number;
  hargaJual: number; qtyFisik: number | null; selisih: number; keterangan: string;
  /** Baseline stok sistem saat opname dimulai — tidak ikut bergeser setelah
   *  simpan, supaya rekap selisih tetap terbaca (bug lama: selisih hilang). */
  stokAwal: number;
  /** Snapshot nilai selisih saat dikunci (fisik - stokAwal). */
  selisihAwal: number;
  // 🔗 Relasi SKU induk: varian share stok tidak boleh diopname (read-only),
  //    menampilkan stok induknya. Hanya SKU induk yang bisa dihitung fisik.
  isVarian: boolean; parentSku: string;
}

/** Hasil satu sesi penutupan opname (dikembalikan server). */
interface OpnameHasil { sku: string; nama: string; stokSistem: number; stokFisik: number; selisih: number; nilaiSelisih: number; ditemukan: boolean; berubah: boolean; }

function StokOpname() {
  const { skus, setSkus, getSku } = useSkus();

  /* Petakan SkuItem dari context ke format opname */
  const cekStokFromSkus = useMemo(() => {
    // Map SKU → stok efektif (induk), supaya varian menampilkan stok induknya.
    const stokInduk = new Map<string, number>();
    for (const s of skus) {
      const resolved = resolveSkuStok(s.sku, s.parentSku, s.tipeStok);
      const target = resolved === s.sku ? s : (skus.find(x => x.sku === resolved) || s);
      stokInduk.set(s.sku, target.stok);
    }
    return skus.map((s: SkuItem) => {
      const isVarian = (s.tipeStok || 'mandiri') === 'share' && resolveSkuStok(s.sku, s.parentSku, s.tipeStok) !== s.sku;
      const parentSku = isVarian ? resolveSkuStok(s.sku, s.parentSku, s.tipeStok) : '';
      return {
        id: s.sku,
        nama: s.nama,
        kategori: s.kategori,
        stok: stokInduk.get(s.sku) ?? s.stok,
        stokMin: s.minStok,
        hargaJual: s.hargaJual,
        isVarian,
        parentSku,
      };
    });
  }, [skus]);

  /**
   * Muat sesi opname dari localStorage.
   * - `stokAwal` = baseline saat SKU pertama kali dihitung. Karena `stok` ikut
   *   berubah setelah simpan, baseline SENGAJA tidak ditimpa selama sesi masih
   *   berjalan — supaya kolom selisih tidak jadi 0 setelah stok diperbarui.
   * - Item yang sudah `saved` dianggap selesai: baseline-nya dibekukan.
   */
  /* Load opname session dari localStorage (biar gak hilang pas refresh) */
  const [items,setItems]=useState<OpnameItem[]>(() => {
    const blank = (): OpnameItem[] => cekStokFromSkus.map(p => ({...p,qtyFisik:null as number|null,selisih:0,keterangan:'',stokAwal:p.stok,selisihAwal:0}));
    if (typeof window === 'undefined') return blank();
    try {
      const saved = localStorage.getItem(OPNAME_STORAGE);
      if (saved) {
        const parsed: OpnameItem[] = JSON.parse(saved);
        // Merge: item yg ada di localStorage tetap, item baru dari skus ditambahkan
        const savedMap = new Map(parsed.map(p => [p.id, p]));
        return cekStokFromSkus.map(p => {
          const existing = savedMap.get(p.id);
          if (!existing) return { ...p, qtyFisik: null, selisih: 0, keterangan: '', stokAwal: p.stok, selisihAwal: 0 };
          // Baseline lama (sebelum fitur ini) → pakai stok saat itu.
          const stokAwal = typeof existing.stokAwal === 'number' ? existing.stokAwal : p.stok;
          const qtyFisik = typeof existing.qtyFisik === 'number' ? existing.qtyFisik : null;
          const selisih = qtyFisik !== null ? qtyFisik - stokAwal : 0;
          return { ...p, qtyFisik, stokAwal, selisih, selisihAwal: selisih, keterangan: existing.keterangan || '' };
        });
      }
    } catch {}
    return blank();
  });

  /* Sinkronkan items jika skus berubah (data baru dari upload/master).
     Baseline (stokAwal) TIDAK ditimpa → rekap selisih tetap utuh walau stok
     sistem sudah diperbarui setelah simpan. */
  useEffect(() => {
    setItems(prev => {
      const prevMap = new Map(prev.map(p => [p.id, p]));
      return cekStokFromSkus.map(p => {
        const existing = prevMap.get(p.id);
        if (!existing) return { ...p, qtyFisik: null, selisih: 0, keterangan: '', stokAwal: p.stok, selisihAwal: 0 };
        const stokAwal = typeof existing.stokAwal === 'number' ? existing.stokAwal : p.stok;
        const selisih = existing.qtyFisik !== null ? existing.qtyFisik - stokAwal : 0;
        return { ...p, qtyFisik: existing.qtyFisik, stokAwal, selisih, selisihAwal: existing.selisihAwal ?? selisih, keterangan: existing.keterangan };
      });
    });
  }, [cekStokFromSkus]);

  /* Persist opname session ke localStorage setiap kali items berubah */
  useEffect(() => {
    try { localStorage.setItem(OPNAME_STORAGE, JSON.stringify(items)); } catch {}
  }, [items]);

  const [saved,setSaved]=useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem('mma_opname_saved');
      return raw ? JSON.parse(raw) : [];
    } catch { return []; }
  });

  /* Persist saved state */
  useEffect(() => {
    try { localStorage.setItem('mma_opname_saved', JSON.stringify(saved)); } catch {}
  }, [saved]);
  const [scanResult,setScanResult]=useState<string|null>(null);
  const [scanError,setScanError]=useState('');
  const [scanSuccess,setScanSuccess]=useState('');
  /** SKU yang sedang disimpan ke server (spinner per baris). */
  const [saving,setSaving]=useState<string[]>([]);
  /** Proses "Selesaikan Opname" sedang berjalan. */
  const [committing,setCommitting]=useState(false);
  /** Info sesi opname terakhir yang berhasil dikomit. */
  const [lastCommit,setLastCommit]=useState<{sesiId:string;berubah:number}|null>(null);
  const inputRefs=useRef<Map<string,HTMLInputElement>>(new Map());

  /* ── Panel koreksi: tampil setelah scan / pilih manual ── */
  const [koreksi,setKoreksi]=useState<{sku:string; nama:string; qty:number}|null>(null);
  const [qtyKoreksi,setQtyKoreksi]=useState('');

  /* ── Hardware scanner (keyboard wedge) — buffer & timer ada di ref ── */

  /* ── Input manual: search + pilih SKU ── */
  const [manualSearch, setManualSearch] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const [manualQty, setManualQty] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  /* ══════ Pagination tabel — 20 baris/halaman biar enteng & cepat ══════ */
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 20;
  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedItems = items.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  // ── Muat foto SKU halaman aktif (biar opname tidak salah barang) ──
  const [gambarMap, setGambarMap] = useState<Record<string, string>>({});
  const [zoomImg, setZoomImg] = useState<{ src: string; nama: string } | null>(null);
  useEffect(() => {
    const ids = paginatedItems.map(p => p.id).filter(Boolean);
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
  }, [paginatedItems]);

  /* Scan/pilih manual → lompat ke halaman tempat SKU itu berada */
  const goToItem = (id: string) => {
    const idx = items.findIndex(p => p.id === id);
    if (idx >= 0) setPage(Math.floor(idx / PAGE_SIZE) + 1);
  };

  const filteredManual = useMemo(() => {
    if (!manualSearch.trim()) return [];
    const q = manualSearch.toLowerCase();
    return items.filter(i =>
      i.id.toLowerCase().includes(q) ||
      i.nama.toLowerCase().includes(q) ||
      i.kategori.toLowerCase().includes(q)
    ).slice(0, 8);
  }, [manualSearch, items]);

  /* Klik luar dropdown → tutup */
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node) &&
          searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const handleFisik=(id:string,val:string)=>{
    const item=items.find(p=>p.id===id);
    if (item?.isVarian) return; // varian read-only, tidak bisa diinput fisik
    setItems(prev=>prev.map(p=>{
      if(p.id!==id)return p;
      const fisik=val===''?null:+val;
      // Konversi ke angka selalu (format Indonesia boleh pakai koma)
      const num = fisik===null||Number.isNaN(fisik) ? null : Math.max(0, Math.trunc(fisik));
      return {...p,qtyFisik:num,selisih:(num??p.stokAwal)-p.stokAwal};
    }));
  };

  /* ── Simpan satu SKU: POST /api/stok-opname (transaksi, diverifikasi) ──
     Versi lama memakai setSkus (upsert SELURUH katalog) dan langsung menandai
     "✅ Simpan" walau SKU tidak ada di master / request gagal. */
  const handleSimpan=async(id:string)=>{
    const item=items.find(p=>p.id===id);
    if(!item||item.qtyFisik===null||item.isVarian)return;
    setSaving(prev=>[...prev,id]);
    setScanError('');
    try {
      const res = await fetch('/api/stok-opname', {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({ items:[{ sku:item.id, stokFisik:item.qtyFisik, keterangan:item.keterangan }], keterangan:'Opname per SKU' }),
      });
      const json = await res.json().catch(()=>({}));
      if(!res.ok) throw new Error(json?.error || 'Gagal menyimpan opname');
      const hasil: OpnameHasil[] = json.hasil || [];
      const satu = hasil.find(h=>h.sku===item.id);
      if(!satu || !satu.ditemukan){
        setScanError(`SKU "${item.id}" tidak ditemukan di Master SKU — stok tidak diubah. Periksa kode SKU / data master.`);
        return;
      }
      // Stok master diperbarui server → sinkronkan state lokal tanpa menulis ulang katalog
      setSkus(prev => prev.map(s => s.sku===item.id ? { ...s, stok: satu.stokFisik } : s));
      setItems(prev => prev.map(p => p.id===item.id ? { ...p, stok: satu.stokFisik, selisih: satu.selisih, selisihAwal: satu.selisih } : p));
      setSaved(prev=>prev.includes(id)?prev:[...prev,id]);
      setLastCommit({ sesiId: json.sesiId || '', berubah: satu.berubah ? 1 : 0 });
    } catch(err:any){
      setScanError(`Gagal menyimpan ${item.id}: ${err?.message || 'kesalahan jaringan'}. Coba lagi.`);
    } finally {
      setSaving(prev=>prev.filter(x=>x!==id));
    }
  };

  /* ── Selesaikan opname: kirim SEMUA baris terhitung dalam satu transaksi ── */
  const selesaiRef = useRef(false);
  const handleSelesaikanOpname = async () => {
    const terisi = items.filter(i => !i.isVarian && i.qtyFisik !== null);
    if (terisi.length === 0) { setScanError('Belum ada SKU yang dihitung. Isi stok fisik dulu.'); return; }
    if (selesaiRef.current) return;
    selesaiRef.current = true;
    setCommitting(true);
    setScanError('');
    try {
      const res = await fetch('/api/stok-opname', {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          items: terisi.map(i => ({ sku:i.id, stokFisik:i.qtyFisik, keterangan:i.keterangan })),
          keterangan: `Opname ${terisi.length} SKU`,
        }),
      });
      const json = await res.json().catch(()=>({}));
      if(!res.ok) throw new Error(json?.error || 'Gagal menyelesaikan opname');
      const hasil: OpnameHasil[] = json.hasil || [];
      const map = new Map(hasil.map(h=>[h.sku,h]));
      // Sinkronkan stok & baseline hasil verifikasi server
      setSkus(prev => prev.map(s => map.has(s.sku) ? { ...s, stok: map.get(s.sku)!.stokFisik } : s));
      setItems(prev => prev.map(p => {
        const h = map.get(p.id);
        return h && h.ditemukan ? { ...p, stok:h.stokFisik, selisih:h.selisih, selisihAwal:h.selisih } : p;
      }));
      const sukses = hasil.filter(h=>h.ditemukan).map(h=>h.sku);
      setSaved(prev => Array.from(new Set([...prev, ...sukses])));
      const gagal = hasil.filter(h=>!h.ditemukan).map(h=>h.sku);
      setLastCommit({
        sesiId: json.sesiId || '',
        berubah: hasil.filter(h=>h.ditemukan && h.berubah).length,
      });
      if (gagal.length > 0) {
        setScanError(`${gagal.length} SKU tidak ditemukan di Master SKU dan tidak diubah: ${gagal.slice(0,5).join(', ')}${gagal.length>5?'…':''}`);
      } else {
        setScanSuccess(`✅ Opname selesai — ${json.totalSku} SKU tersimpan (${json.totalSelisih > 0 ? '+' : ''}${json.totalSelisih} selisih, nilai Rp ${Number(json.nilaiSelisih||0).toLocaleString('id-ID')}). Data sudah masuk tab Stok di Laporan.`);
      }
      window.dispatchEvent(new Event('refresh-laporan'));
    } catch(err:any){
      setScanError(`Gagal menyelesaikan opname: ${err?.message || 'kesalahan jaringan'}. Stok tidak diubah sama sekali (transaksi dibatalkan).`);
    } finally {
      setCommitting(false);
      selesaiRef.current = false;
    }
  };

  /* ── Reset sesi opname (mulai hitung baru) ── */
  const handleResetSesi = () => {
    if (typeof window !== 'undefined' && !window.confirm('Reset sesi opname? Semua angka fisik yang belum disimpan akan hilang. Stok master tidak berubah.')) return;
    const blank = cekStokFromSkus.map(p => ({...p,qtyFisik:null as number|null,selisih:0,keterangan:'',stokAwal:p.stok,selisihAwal:0}));
    setItems(blank);
    setSaved([]);
    setScanError(''); setScanSuccess(''); setLastCommit(null);
    setPage(1);
  };

  /* ── Temukan SKU & buka panel koreksi ── */
  const onSkuScanned=(sku:string)=>{
    const found=findScannedCode(items, sku, p => p.id);
    if(found){
      if (found.isVarian) {
        setScanError(`"${found.id}" adalah varian — stok mengikuti SKU induk ${found.parentSku}. Opname dilakukan pada SKU induk.`);
        return;
      }
      const current=found.qtyFisik??0;
      setKoreksi({sku:found.id, nama:found.nama, qty:current});
      setQtyKoreksi(String(current||''));
      setScanError('');
      goToItem(found.id);
      setTimeout(()=>{
        const el=inputRefs.current.get(found.id);
        el?.scrollIntoView({behavior:'smooth',block:'center'});
      },300);
    }else{
      setScanError(`SKU "${sku}" tidak ditemukan.`);
    }
  };

  /* ── Pilih dari dropdown manual ── */
  const onManualSelect = (item: OpnameItem) => {
    if (item.isVarian) {
      setScanError(`"${item.id}" adalah varian — stok mengikuti SKU induk ${item.parentSku}. Opname dilakukan pada SKU induk.`);
      setManualSearch(''); setShowDropdown(false);
      return;
    }
    const current = item.qtyFisik ?? 0;
    setKoreksi({ sku: item.id, nama: item.nama, qty: current });
    setQtyKoreksi(String(current || ''));
    setManualSearch('');
    setShowDropdown(false);
    setManualQty('');
    goToItem(item.id);
    setTimeout(() => {
      const el = inputRefs.current.get(item.id);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 300);
  };

  /**
   * Input manual cepat: SKU harus EXACT match.
   * Versi lama mengambil `nama.includes(...)` pertama → bisa mengisi barang yang
   * salah (mis. "kaos" masuk ke "Kaos Kaki"). Sekarang kalau tidak exact, kita
   * minta user memilih dari dropdown — tidak menebak.
   */
  const onManualQuickInput = () => {
    const q = manualSearch.trim();
    if (!q || manualQty === '') return;
    const qty = Math.max(0, Math.trunc(+manualQty || 0));
    const exact = items.find(i => i.id.toLowerCase() === q.toLowerCase());
    if (!exact) {
      setScanError(`SKU "${q}" tidak cocok persis. Pilih produk dari daftar dropdown supaya tidak salah barang.`);
      setShowDropdown(true);
      return;
    }
    if (exact.isVarian) {
      setScanError(`"${exact.id}" adalah varian — stok mengikuti SKU induk ${exact.parentSku}. Opname dilakukan pada SKU induk.`);
      setManualSearch(''); setManualQty(''); setShowDropdown(false);
      return;
    }
    setItems(prev => prev.map(p => p.id === exact.id ? { ...p, qtyFisik: qty, selisih: qty - p.stokAwal } : p));
    setScanError('');
    setManualSearch('');
    setManualQty('');
    setShowDropdown(false);
    goToItem(exact.id);
  };

  /* ── Konfirmasi koreksi ── */
  const confirmKoreksi=()=>{
    if(!koreksi)return;
    const qty=Math.max(0, Math.trunc(+qtyKoreksi||0));
    setItems(prev=>prev.map(p=>p.id===koreksi.sku?{...p,qtyFisik:qty,selisih:qty-p.stokAwal}:p));
    setKoreksi(null);setQtyKoreksi('');setScanResult(null);
  };

  /* ══════ Hardware Scanner (keyboard wedge) ══════
     Buffer disimpan di ref (bukan state) supaya karakter terakhir tidak hilang:
     versi lama membaca `hwBuffer` dari state tepat saat Enter — setState terakhir
     belum ter-flush sehingga SKU bisa terbaca kurang 1 karakter. Jeda antar
     karakter juga dilonggarkan (150ms) untuk scanner Bluetooth yang lambat. */
  const hwBufferRef = useRef('');
  const hwTimerRef = useRef<ReturnType<typeof setTimeout>|null>(null);
  const hwLastRef = useRef(0);
  const [hwActive,setHwActive] = useState(false);
  useEffect(()=>{
    const reset = () => { hwBufferRef.current=''; setHwActive(false); };
    const onKeyDown=(e:KeyboardEvent)=>{
      const tag=(e.target as HTMLElement)?.tagName;
      if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT')return;
      const now=Date.now();
      if(now-hwLastRef.current>150){ hwBufferRef.current=''; if(hwTimerRef.current)clearTimeout(hwTimerRef.current); }
      hwLastRef.current=now;
      if(e.key==='Enter'){
        const scanned=hwBufferRef.current.trim();
        reset();
        if(scanned){ setScanResult(scanned); onSkuScanned(scanned); }
        e.preventDefault();
      }else if(e.key.length===1){
        hwBufferRef.current += e.key;
        setHwActive(true);
        if(hwTimerRef.current)clearTimeout(hwTimerRef.current);
        hwTimerRef.current=setTimeout(reset,400);
      }
    };
    window.addEventListener('keydown',onKeyDown);
    return ()=>{ window.removeEventListener('keydown',onKeyDown); if(hwTimerRef.current)clearTimeout(hwTimerRef.current); };
  },[items]);

  /* ══════ Render ══════ */
  const totalSelisih=items.reduce((s,i)=>s+(i.qtyFisik!==null?i.selisih:0),0);
  const sudahDihitung=items.filter(i=>i.qtyFisik!==null).length;
  const belumDisimpan=items.filter(i=>!i.isVarian && i.qtyFisik!==null && !saved.includes(i.id)).length;
  const totalNilaiSelisih=items.reduce((s,i)=>{
    if(i.qtyFisik===null) return s;
    const hpp=getSku(i.id)?.hargaBaru ?? 0;
    return s + i.selisih * hpp;
  },0);

  return (
    <div>
      <div className="mb-1 h-1 w-16 rounded-full bg-gradient-to-r from-brand-500 to-brand-300" />

      {/* Header + Scan button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-800 sm:text-xl">Stok Opname</h2>
          <p className="mt-1 text-sm text-slate-500">Scan barcode, gunakan mesin scanner, atau cari manual SKU/produk di bawah.</p>
        </div>
        <div className="flex gap-2">
          <div className="hidden sm:flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-500">
            <span>🖨️</span><span>Scanner siap</span><span className={`ml-1 h-2 w-2 rounded-full ${hwActive?'bg-emerald-400 animate-pulse':'bg-slate-300'}`} />
          </div>
          <InventoryScanner onScan={code => { setScanSuccess(''); setScanResult(code); onSkuScanned(code); }} />
        </div>
      </div>

      {/* Info akses kamera di HP */}
      <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
        📷 Kamera hanya aktif di <strong>https://erp-mma.tech</strong> (HTTPS). Saat pertama kali scan, browser akan minta izin kamera — pilih <strong>"Izinkan"</strong>. Kalau pernah menolak, buka Pengaturan Browser → Izin → Kamera untuk situs ini.
      </p>

      {/* ── INPUT MANUAL: Search + Quick Input ── */}
      <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-400">✍️ Input Manual — cari SKU atau nama produk</p>
        <div className="flex flex-wrap items-end gap-3">
          {/* Search box + dropdown */}
          <div className="relative flex-1 min-w-[220px]" ref={dropdownRef}>
            <input
              ref={searchRef}
              type="text"
              value={manualSearch}
              onChange={e => { setManualSearch(e.target.value); setShowDropdown(true); }}
              onFocus={() => { if (manualSearch.trim()) setShowDropdown(true); }}
              onKeyDown={e => { if (e.key === 'Enter' && filteredManual.length === 1) onManualSelect(filteredManual[0]); }}
              placeholder="🔍 Ketik SKU atau nama produk…"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
            />
            {/* Dropdown hasil pencarian */}
            {showDropdown && manualSearch.trim() && (
              <div className="absolute z-20 mt-1 w-full rounded-xl border border-slate-200 bg-white shadow-lg">
                {filteredManual.length === 0 ? (
                  <p className="px-4 py-3 text-sm text-slate-400">Tidak ditemukan. Coba kata kunci lain.</p>
                ) : (
                  filteredManual.map(item => (
                    <button
                      key={item.id}
                      onClick={() => onManualSelect(item)}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-brand-50 transition first:rounded-t-xl last:rounded-b-xl"
                    >
                      <span className="font-mono text-xs text-brand-600 w-[100px] shrink-0">{item.id}</span>
                      <span className="truncate font-medium text-slate-700">{item.nama}</span>
                      <span className="ml-auto shrink-0 text-xs text-slate-400">Stok: {item.stok}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
          {/* Quick Qty + Submit */}
          <div className="flex items-center gap-2">
            <input
              type="number"
              value={manualQty}
              onChange={e => setManualQty(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') onManualQuickInput(); }}
              placeholder="Qty"
              className="w-20 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-center text-sm font-bold focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
            />
            <button
              onClick={onManualQuickInput}
              disabled={!manualSearch.trim() || manualQty === ''}
              className="rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:bg-slate-300 disabled:cursor-not-allowed transition"
            >
              ✅ Input
            </button>
          </div>
        </div>
      </div>


      {/* Panel Koreksi — muncul setelah scan / pilih manual */}
      {koreksi&&(
        <div className="mt-3 rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex-1 min-w-[180px]">
              <p className="text-xs text-amber-600 font-semibold uppercase tracking-wide">✅ SKU Terbaca — Koreksi Jumlah</p>
              <p className="mt-0.5 font-mono text-sm font-bold text-slate-800">{koreksi.sku}</p>
              <p className="text-sm text-slate-600 truncate max-w-[300px]" title={koreksi.nama}>{koreksi.nama}</p>
            </div>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-600">Qty Fisik:</span>
                <input type="number" value={qtyKoreksi} onChange={e=>setQtyKoreksi(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')confirmKoreksi();}} className="w-20 rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-center text-sm font-bold text-slate-800 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200" autoFocus />
              </label>
              <button onClick={confirmKoreksi} className="rounded-xl bg-brand-500 px-4 py-1.5 text-sm font-semibold text-white hover:bg-brand-700">✅ Konfirmasi</button>
              <button onClick={()=>{setKoreksi(null);setScanResult(null);}} className="rounded-xl bg-slate-100 px-3 py-1.5 text-sm text-slate-500 hover:bg-slate-200">✕ Batal</button>
            </div>
          </div>
          <p className="mt-2 text-xs text-amber-500">Stok sistem: <strong>{items.find(p=>p.id===koreksi.sku)?.stok??'-'}</strong> → Selisih: <strong className={(+qtyKoreksi||0)-(items.find(p=>p.id===koreksi.sku)?.stok??0)===0?'text-emerald-600':'text-red-600'}>{(+qtyKoreksi||0)-(items.find(p=>p.id===koreksi.sku)?.stok??0)>=0?'+':''}{(+qtyKoreksi||0)-(items.find(p=>p.id===koreksi.sku)?.stok??0)}</strong></p>
        </div>
      )}

      {/* Scan Result Feedback */}
      {scanResult&&!koreksi&&(
        <div className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-500">
          Terakhir scan: <code className="font-mono text-slate-700">{scanResult}</code>
        </div>
      )}
      {scanError&&(
        <div className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{scanError}</div>
      )}
      {scanSuccess&&(
        <div className="mt-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{scanSuccess}</div>
      )}

      {/* ── Aksi sesi: selesaikan semua sekaligus / mulai baru ── */}
      <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <p className="mr-auto text-xs text-slate-500">
          {belumDisimpan > 0
            ? <>⚠️ <strong>{belumDisimpan}</strong> SKU sudah dihitung tapi belum disimpan. Klik <strong>Selesaikan Opname</strong> untuk menyimpan semua sekaligus.</>
            : <>Semua hasil hitung sudah tersimpan. Tekan <strong>Reset Sesi</strong> bila mau mulai hitung periode berikutnya.</>}
          {lastCommit && <span className="ml-1 text-emerald-600">Sesi {lastCommit.sesiId ? `#${lastCommit.sesiId.slice(0,8)}` : ''} tercatat • {lastCommit.berubah} stok berubah.</span>}
        </p>
        <button
          onClick={handleResetSesi}
          disabled={committing}
          className="rounded-xl bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-200 disabled:opacity-50"
        >↺ Reset Sesi</button>
        <button
          onClick={handleSelesaikanOpname}
          disabled={committing || sudahDihitung === 0}
          className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow hover:bg-emerald-700 disabled:bg-slate-300 disabled:cursor-not-allowed"
        >{committing ? 'Menyimpan…' : `✅ Selesaikan Opname (${sudahDihitung} SKU)`}</button>
      </div>

      {/* Ringkasan */}
      <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-4">
        <div className="rounded-xl bg-brand-50 p-3 text-center"><p className="text-2xl font-bold text-brand-700">{items.length}</p><p className="text-xs text-brand-500">Total SKU</p></div>
        <div className="rounded-xl bg-amber-50 p-3 text-center"><p className="text-2xl font-bold text-amber-600">{sudahDihitung}</p><p className="text-xs text-amber-500">Sudah Dihitung</p></div>
        <div className="rounded-xl bg-slate-50 p-3 text-center"><p className="text-2xl font-bold text-slate-600">{items.length - sudahDihitung}</p><p className="text-xs text-slate-400">Belum</p></div>
        <div className={`rounded-xl p-3 text-center ${totalSelisih===0?'bg-emerald-50':totalSelisih>0?'bg-blue-50':'bg-red-50'}`}>
          <p className={`text-2xl font-bold ${totalSelisih===0?'text-emerald-600':totalSelisih>0?'text-blue-600':'text-red-600'}`}>{totalSelisih>0?'+':''}{totalSelisih}</p>
          <p className="text-xs text-slate-500">Total Selisih</p>
          <p className={`text-[10px] font-semibold ${totalNilaiSelisih < 0 ? 'text-red-500' : 'text-slate-400'}`}>
            {totalNilaiSelisih !== 0 ? `${totalNilaiSelisih > 0 ? '+' : '−'} Rp ${Math.abs(totalNilaiSelisih).toLocaleString('id-ID')}` : '—'}
          </p>
        </div>
      </div>

      {/* Progress bar */}
      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-500 transition-all duration-500" style={{width:`${items.length>0?(sudahDihitung/items.length)*100:0}%`}} /></div>

      {/* Tabel Opname — kolom dirapihkan */}
      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-100">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="bg-brand-50 text-xs uppercase text-brand-500">
              <th className="w-[40px] px-3 py-3 text-center font-semibold">No</th>
              <th className="w-[110px] px-3 py-3 font-semibold whitespace-nowrap">SKU</th>
              <th className="px-3 py-3 font-semibold whitespace-nowrap">Nama Produk</th>
              <th className="w-[90px] px-3 py-3 font-semibold whitespace-nowrap hidden sm:table-cell">Kategori</th>
              <th className="w-[80px] px-3 py-3 text-center font-semibold">Stok<br/>Sistem</th>
              <th className="w-[90px] px-3 py-3 text-center font-semibold">Stok<br/>Fisik</th>
              <th className="w-[75px] px-3 py-3 text-center font-semibold">Selisih</th>
              <th className="w-[95px] px-3 py-3 text-center font-semibold">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50 bg-white">
            {paginatedItems.map((item, idx) => {
              const isCounted = item.qtyFisik !== null;
              const isSaved = saved.includes(item.id);
              const selisihVal = isCounted ? item.selisih : 0;
              const isReadOnly = item.isVarian;
              return (
                <tr key={item.id} className={`transition hover:bg-slate-50 ${isReadOnly ? 'opacity-80' : ''} ${isSaved ? 'bg-emerald-50/60' : isCounted ? 'bg-amber-50/40' : ''}`}>
                  {/* No */}
                  <td className="px-3 py-3 text-center text-xs text-slate-400">{(safePage - 1) * PAGE_SIZE + idx + 1}</td>
                  {/* SKU */}
                  <td className="px-3 py-3 font-mono text-xs font-semibold text-brand-700">
                    {item.id}
                    {isReadOnly && <span className="ml-1 inline-flex items-center gap-0.5 rounded-full bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700" title={`Varian — stok mengikuti SKU induk ${item.parentSku}`}>🔗 varian</span>}
                  </td>
                  {/* Nama Produk */}
                  <td className="px-3 py-3 font-medium text-slate-800" title={item.nama}>
                    <div className="flex items-center gap-2">
                      {gambarMap[item.id]
                        ? (
                          <button
                            type="button"
                            onClick={() => setZoomImg({ src: gambarMap[item.id], nama: item.nama })}
                            title="Klik untuk perbesar"
                            className="shrink-0 rounded-lg border border-slate-100 bg-white p-0 transition hover:scale-110 hover:border-brand-300"
                          >
                            <img src={gambarMap[item.id]} alt="" className="h-9 w-9 rounded-lg object-contain" />
                          </button>
                        )
                        : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-50 text-base">📦</span>}
                      <span className="max-w-[200px] truncate">{item.nama}</span>
                    </div>
                  </td>
                  {/* Kategori (hidden on mobile) */}
                  <td className="px-3 py-3 text-xs text-slate-500 hidden sm:table-cell">
                    {item.kategori ? <span className="rounded-full bg-slate-100 px-2 py-0.5">{item.kategori}</span> : <span className="text-slate-300">-</span>}
                  </td>
                  {/* Stok Sistem (baseline saat opname dimulai) */}
                  <td className="px-3 py-3 text-center font-semibold text-slate-700">
                    {item.stokAwal}
                    {isReadOnly && <div className="text-[10px] font-normal text-indigo-500">dari induk</div>}
                    {item.qtyFisik !== null && !isSaved && item.stokAwal !== item.stok && (
                      <div className="text-[10px] font-normal text-slate-400">kini {item.stok}</div>
                    )}
                    {isSaved && <div className="text-[10px] font-normal text-emerald-500">tersimpan</div>}
                  </td>
                  {/* Stok Fisik */}
                  <td className="px-3 py-3 text-center">
                    {isReadOnly ? (
                      <span className="inline-flex items-center justify-center w-[68px] rounded-lg bg-slate-100 px-2 py-1.5 text-center text-sm font-bold text-slate-400" title={`Stok mengikuti SKU induk ${item.parentSku}`}>{item.stok}</span>
                    ) : (
                      <input
                        ref={el => { if (el) inputRefs.current.set(item.id, el); }}
                        type="number"
                        value={item.qtyFisik ?? ''}
                        onChange={e => handleFisik(item.id, e.target.value)}
                        placeholder="-"
                        className="w-[68px] rounded-lg border border-slate-200 px-2 py-1.5 text-center text-sm font-bold text-slate-800 placeholder:text-slate-300 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
                      />
                    )}
                  </td>
                  {/* Selisih */}
                  <td className={`px-3 py-3 text-center font-bold text-sm ${isReadOnly ? 'text-slate-300' : !isCounted ? 'text-slate-300' : selisihVal === 0 ? 'text-emerald-600' : selisihVal > 0 ? 'text-blue-600' : 'text-red-600'}`}>
                    {isReadOnly ? '🔒' : (isCounted ? (selisihVal > 0 ? '+' : '') + selisihVal : '-')}
                  </td>
                  {/* Status + Aksi */}
                  <td className="px-3 py-3 text-center">
                    {isReadOnly ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-500" title={`Stok otomatis dari SKU induk ${item.parentSku}`}>🔒 Ikut induk</span>
                    ) : isSaved ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">✅ Tersimpan</span>
                    ) : isCounted ? (
                      <button
                        onClick={() => handleSimpan(item.id)}
                        disabled={saving.includes(item.id)}
                        className="rounded-lg bg-brand-500 px-3 py-1 text-xs font-semibold text-white hover:bg-brand-700 transition disabled:bg-slate-300 disabled:cursor-wait"
                      >{saving.includes(item.id) ? 'Menyimpan…' : 'Simpan'}</button>
                    ) : (
                      <span className="text-xs text-slate-400">-</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Pagination — 20 baris/halaman biar enteng */}
      {items.length > PAGE_SIZE && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-500">Menampilkan <strong>{((safePage - 1) * PAGE_SIZE) + 1}–{Math.min(safePage * PAGE_SIZE, items.length)}</strong> dari <strong>{items.length}</strong> SKU</p>
          <div className="flex items-center gap-1">
            <button onClick={() => setPage(1)} disabled={safePage === 1} className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-brand-50 disabled:opacity-40">«</button>
            <button onClick={() => setPage(safePage - 1)} disabled={safePage === 1} className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-brand-50 disabled:opacity-40">‹</button>
            <span className="px-2 py-1 text-xs font-bold text-slate-700">Hal {safePage} / {totalPages}</span>
            <button onClick={() => setPage(safePage + 1)} disabled={safePage === totalPages} className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-brand-50 disabled:opacity-40">›</button>
            <button onClick={() => setPage(totalPages)} disabled={safePage === totalPages} className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-brand-50 disabled:opacity-40">»</button>
          </div>
        </div>
      )}

      {/* ── Zoom gambar (lightbox) ── */}
      {zoomImg && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-4" onClick={() => setZoomImg(null)}>
          <div className="max-w-md rounded-2xl bg-white p-3 shadow-2xl" onClick={e => e.stopPropagation()}>
            <img src={zoomImg.src} alt={zoomImg.nama} className="max-h-[60vh] w-auto rounded-xl object-contain" />
            <div className="mt-2 flex items-center justify-between gap-2">
              <p className="flex-1 truncate text-sm font-bold text-slate-800">{zoomImg.nama}</p>
              <button onClick={() => setZoomImg(null)} className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-200">Tutup</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function BarangMasuk() {
  const { updateStok } = useSkus();
  const [entries, setEntries] = useState<any[]>([]);

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch('/api/barang-masuk');
      if (res.ok) setEntries(await res.json());
    } catch {}
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleAdd = useCallback((entry: BarangMasukEntry) => {
    fetch('/api/barang-masuk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
    }).then(async res => {
      if (res.ok) {
        const result = await res.json();
        // Idempotent PO retry: record lama tidak boleh menaikkan stok lokal lagi.
        if (!result.duplicate) void updateStok(entry.sku, entry.jumlah);
        fetchData();
      }
    }).catch(() => {});
  }, [fetchData, updateStok]);

  const allEntries = entries;

  return (
    <div>
      <div className="mb-1 h-1 w-16 rounded-full bg-gradient-to-r from-brand-500 to-brand-300" />
      <h2 className="text-lg font-bold text-slate-800 sm:text-xl">Barang Masuk</h2>
      <p className="mt-1 text-sm text-slate-500">Pencatatan penerimaan barang dari supplier</p>

      <div className="mt-4">
        <BarangMasukForm onAdd={handleAdd} />
      </div>

      <div className="mt-5 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-brand-100 text-xs uppercase text-brand-500">
              <th className="pb-2 pr-3 font-semibold">Produk</th>
              <th className="pb-2 pr-3 font-semibold">Jumlah</th>
              <th className="pb-2 pr-3 font-semibold">Supplier</th>
              <th className="pb-2 pr-3 font-semibold">No. PO</th>
              <th className="pb-2 font-semibold">Tanggal</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {allEntries.map((item) => (
              <tr key={item.id} className="hover:bg-brand-50/50">
                <td className="py-2.5 pr-3 font-medium text-slate-800">{item.produk}</td>
                <td className="py-2.5 pr-3 font-semibold text-brand-600">+{item.jumlah}</td>
                <td className="py-2.5 pr-3 text-slate-600">{item.supplier}</td>
                <td className="py-2.5 pr-3 font-mono text-xs font-semibold text-indigo-700">{item.noPO || '—'}</td>
                <td className="py-2.5 text-slate-500">{item.tanggal}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function BarangKeluar() {
  const { updateStok } = useSkus();
  const [entries, setEntries] = useState<any[]>([]);

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch('/api/barang-keluar');
      if (res.ok) setEntries(await res.json());
    } catch {}
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleAdd = useCallback((entry: BarangKeluarEntry) => {
    fetch('/api/barang-keluar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
    }).then(res => {
      if (res.ok) {
        // Stok SKU (sku_master) ikut turun
        void updateStok(entry.sku, -entry.jumlah);
        fetchData();
      }
    }).catch(() => {});
  }, [fetchData, updateStok]);

  return (
    <div>
      <div className="mb-1 h-1 w-16 rounded-full bg-gradient-to-r from-brand-500 to-brand-300" />
      <h2 className="text-lg font-bold text-slate-800 sm:text-xl">Barang Keluar</h2>
      <p className="mt-1 text-sm text-slate-500">Pencatatan pengeluaran barang</p>

      <div className="mt-4">
        <BarangKeluarForm onAdd={handleAdd} />
      </div>

      <div className="mt-5 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-brand-100 text-xs uppercase text-brand-500">
              <th className="pb-2 pr-3 font-semibold">Produk</th>
              <th className="pb-2 pr-3 font-semibold">Jumlah</th>
              <th className="pb-2 pr-3 font-semibold">Keperluan</th>
              <th className="pb-2 font-semibold">Tanggal</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {entries.map((item) => (
              <tr key={item.id} className="hover:bg-brand-50/50">
                <td className="py-2.5 pr-3 font-medium text-slate-800">{item.produk}</td>
                <td className="py-2.5 pr-3 font-semibold text-red-500">-{item.jumlah}</td>
                <td className="py-2.5 pr-3 text-slate-600">{item.keperluan}</td>
                <td className="py-2.5 text-slate-500">{item.tanggal}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CekStok() {
  const { skus } = useSkus();
  const [search, setSearch] = useState('');
  const [scannedSku, setScannedSku] = useState('');
  const [sortBy, setSortBy] = useState<'nama' | 'stok'>('nama');
  const [limit, setLimit] = useState(100); // paginasi — jangan render ribuan baris sekaligus

  /* Petakan SkuItem dari context ke format cek stok */
  const cekStokFromSkus = useMemo(() => skus.map((s: SkuItem) => ({
    id: s.sku,
    nama: s.nama,
    kategori: s.kategori,
    stok: s.stok,
    stokMin: s.minStok,
    hargaJual: s.hargaJual,
  })), [skus]);

  const filtered = cekStokFromSkus
    .filter((item) => {
      if (scannedSku) return item.id === scannedSku;
      const q = search.toLowerCase().trim();
      return item.nama.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.kategori.toLowerCase().includes(q);
    })
    .sort((a, b) => {
      if (sortBy === 'nama') return a.nama.localeCompare(b.nama);
      return a.stok - b.stok;
    });

  const totalProduk = cekStokFromSkus.length;
  const menipis = cekStokFromSkus.filter((i) => i.stok < i.stokMin).length;

  return (
    <div>
      <div className="mb-1 h-1 w-16 rounded-full bg-gradient-to-r from-brand-500 to-brand-300" />
      <h2 className="text-lg font-bold text-slate-800 sm:text-xl">Cek Stok</h2>
      <p className="mt-1 text-sm text-slate-500">Daftar stok real-time semua produk</p>

      {/* Ringkasan */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl bg-brand-50 p-3 text-center">
          <p className="text-2xl font-bold text-brand-700">{totalProduk}</p>
          <p className="text-xs text-brand-500">Total Produk</p>
        </div>
        <div className="rounded-xl bg-red-50 p-3 text-center">
          <p className="text-2xl font-bold text-red-600">{menipis}</p>
          <p className="text-xs text-red-500">Stok Menipis</p>
        </div>
        <div className="rounded-xl bg-emerald-50 p-3 text-center">
          <p className="text-2xl font-bold text-emerald-600">{totalProduk - menipis}</p>
          <p className="text-xs text-emerald-500">Stok Aman</p>
        </div>
      </div>

      {/* Pencarian */}
      <div className="mt-4 flex flex-wrap items-start gap-2">
        <InventoryScanner onScan={code => {
          const item = findScannedCode(skus, code, s => s.sku);
          if (!item) return 'Kode tidak cocok dengan satu SKU terdaftar.';
          setScannedSku(item.sku); setSearch(item.sku); setLimit(100);
        }} />
        <input
          type="text"
          value={search}
          onChange={(e) => { setScannedSku(''); setSearch(e.target.value); setLimit(100); }}
          placeholder="🔍 Cari nama produk, SKU, atau kategori..."
          className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 sm:max-w-xs"
        />
      </div>

      {/* Tabel */}
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-brand-100 text-xs uppercase text-brand-500">
              <th
                className="cursor-pointer pb-2 pr-3 font-semibold hover:text-brand-700"
                onClick={() => setSortBy('nama')}
              >
                Produk {sortBy === 'nama' ? '▲' : ''}
              </th>
              <th className="pb-2 pr-3 font-semibold">SKU</th>
              <th className="pb-2 pr-3 font-semibold">Kategori</th>
              <th className="pb-2 pr-3 font-semibold">Harga Jual</th>
              <th
                className="cursor-pointer pb-2 pr-3 font-semibold hover:text-brand-700"
                onClick={() => setSortBy('stok')}
              >
                Stok {sortBy === 'stok' ? '▲' : ''}
              </th>
              <th className="pb-2 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-6 text-center text-slate-400">
                  Tidak ada produk ditemukan.
                </td>
              </tr>
            ) : (
              filtered.slice(0, limit).map((item) => {
                const maxStok = 50; // batas visual
                const barWidth = Math.min((item.stok / maxStok) * 100, 100);
                return (
                  <tr key={item.id} className="hover:bg-brand-50/50">
                    <td className="py-2.5 pr-3 font-medium text-slate-800">{item.nama}</td>
                    <td className="py-2.5 pr-3 font-mono text-xs text-indigo-600">{item.id}</td>
                    <td className="py-2.5 pr-3 text-slate-600">{item.kategori}</td>
                    <td className="py-2.5 pr-3 text-slate-600">Rp {item.hargaJual.toLocaleString('id-ID')}</td>
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2">
                        <span className="w-10 text-right text-sm font-semibold text-slate-700">{item.stok}</span>
                        <div className="h-2 w-20 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full transition-all ${item.stok < item.stokMin ? 'bg-red-400' : 'bg-brand-500'}`}
                            style={{ width: `${barWidth}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                        item.stok < item.stokMin
                          ? 'bg-red-100 text-red-600'
                          : 'bg-emerald-100 text-emerald-600'
                      }`}>
                        {item.stok < item.stokMin ? '⚠ Menipis' : '✓ Aman'}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Paginasi — tampilkan bertahap agar UI tetap ringan */}
      {filtered.length > limit && (
        <div className="mt-3 text-center">
          <button
            onClick={() => setLimit(l => l + 100)}
            className="rounded-xl bg-brand-50 px-4 py-2 text-xs font-semibold text-brand-700 hover:bg-brand-100"
          >
            ⬇ Tampilkan 100 lagi • sisa {filtered.length - limit} dari {filtered.length} produk
          </button>
        </div>
      )}
    </div>
  );
}

function RiwayatMutasi() {
  const { skus } = useSkus();
  const [scannedProduct, setScannedProduct] = useState('');
  const [filterTipe, setFilterTipe] = useState<'semua' | 'masuk' | 'keluar'>('semua');
  const [searchProduk, setSearchProduk] = useState('');
  const [data, setData] = useState<any[]>([]);

  const fetchData = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (filterTipe !== 'semua') params.set('tipe', filterTipe);
      if (scannedProduct) params.set('produk_exact', scannedProduct);
      else if (searchProduk) params.set('produk', searchProduk);
      const res = await fetch(`/api/riwayat-mutasi?${params}`);
      if (res.ok) setData(await res.json());
    } catch {}
  }, [filterTipe, searchProduk, scannedProduct]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const filtered = data;

  const totalMasuk = data
    .filter((i: any) => i.tipe === 'masuk')
    .reduce((sum: number, i: any) => sum + Number(i.jumlah), 0);
  const totalKeluar = data
    .filter((i: any) => i.tipe === 'keluar')
    .reduce((sum: number, i: any) => sum + Number(i.jumlah), 0);

  return (
    <div>
      <div className="mb-1 h-1 w-16 rounded-full bg-gradient-to-r from-brand-500 to-brand-300" />
      <h2 className="text-lg font-bold text-slate-800 sm:text-xl">Riwayat Mutasi</h2>
      <p className="mt-1 text-sm text-slate-500">Log kronologis pergerakan barang</p>

      {/* Ringkasan */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl bg-brand-50 p-3 text-center">
          <p className="text-xl font-bold text-brand-700">+{totalMasuk}</p>
          <p className="text-xs text-brand-500">Total Barang Masuk</p>
        </div>
        <div className="rounded-xl bg-red-50 p-3 text-center">
          <p className="text-xl font-bold text-red-600">-{totalKeluar}</p>
          <p className="text-xs text-red-500">Total Barang Keluar</p>
        </div>
        <div className="rounded-xl bg-slate-50 p-3 text-center">
          <p className="text-xl font-bold text-slate-700">{filtered.length}</p>
          <p className="text-xs text-slate-500">Log Tercatat</p>
        </div>
      </div>

      {/* Filter */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <InventoryScanner onScan={code => {
          const item = findScannedCode(skus, code, s => s.sku);
          if (!item) return 'Kode tidak cocok dengan satu SKU terdaftar.';
          // Riwayat mutasi menyimpan NAMA produk (tabel mutasi_stok → produk),
          // jadi pencarian memakai nama. Kalau nama tidak unik, hasil bisa
          // bercampur → beri tahu petugas, bukan diam-diam menyaring.
          setScannedProduct(item.nama); setSearchProduk(item.nama); setFilterTipe('semua');
          const kembar = skus.filter(s => s.nama.trim().toLowerCase() === item.nama.trim().toLowerCase()).length;
          if (kembar > 1) return `⚠️ ${kembar} SKU memakai nama "${item.nama}" — riwayat bisa bercampur. Gunakan filter manual.`;
        }} />
        {(['semua', 'masuk', 'keluar'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setFilterTipe(t)}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition sm:text-sm ${
              filterTipe === t
                ? 'bg-brand-500 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-brand-50'
            }`}
          >
            {t === 'semua' ? '📋 Semua' : t === 'masuk' ? '📥 Masuk' : '📤 Keluar'}
          </button>
        ))}
        <input
          type="text"
          value={searchProduk}
          onChange={(e) => { setScannedProduct(''); setSearchProduk(e.target.value); }}
          placeholder="🔍 Filter produk..."
          className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 sm:ml-auto sm:text-sm"
        />
      </div>

      {/* Tabel */}
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-brand-100 text-xs uppercase text-brand-500">
              <th className="pb-2 pr-3 font-semibold">Produk</th>
              <th className="pb-2 pr-3 font-semibold">Tipe</th>
              <th className="pb-2 pr-3 font-semibold">Jumlah</th>
              <th className="pb-2 pr-3 font-semibold">Keterangan</th>
              <th className="pb-2 font-semibold">Tanggal</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-6 text-center text-slate-400">
                  Tidak ada mutasi ditemukan.
                </td>
              </tr>
            ) : (
              filtered.map((item) => (
                <tr key={item.id} className="hover:bg-brand-50/50">
                  <td className="py-2.5 pr-3 font-medium text-slate-800">{item.produk}</td>
                  <td className="py-2.5 pr-3">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                      item.tipe === 'masuk'
                        ? 'bg-brand-100 text-brand-700'
                        : 'bg-red-100 text-red-600'
                    }`}>
                      {item.tipe === 'masuk' ? '📥 Masuk' : '📤 Keluar'}
                    </span>
                  </td>
                  <td className={`py-2.5 pr-3 font-semibold ${item.tipe === 'masuk' ? 'text-brand-600' : 'text-red-500'}`}>
                    {item.tipe === 'masuk' ? '+' : '-'}{item.jumlah}
                  </td>
                  <td className="py-2.5 pr-3 text-slate-600">{item.keterangan}</td>
                  <td className="py-2.5 text-slate-500">{item.tanggal}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ── PO Checklist ── */
interface PoCheckItem { sku: string; nama: string; qty: number; noPO: string; supplier: string; sampaiAt: string; checked: boolean; petugas?: string; kendaraan?: string; synced?: boolean; updatedAt?: number; }

/* ── Koreksi PO Types ── */
interface KoreksiPO {
  id: string;
  noPO: string;
  sku: string;
  namaSku: string;
  qty: number;
  supplierNama: string;
  jenisKoreksi: 'salah_datang' | 'tidak_datang' | 'rusak' | 'tidak_lengkap';
  catatan: string;
  status: 'pending' | 'retur' | 'tukar' | 'selesai';
  diajukanOleh: string;
  diajukanPada: string;
  diprosesPada?: string;
}

const KOREKSI_STORAGE = 'mma_koreksi_po';

const JENIS_KOREKSI: Record<string, { label: string; icon: string }> = {
  salah_datang: { label: 'Barang Salah Datang', icon: '❌' },
  tidak_datang: { label: 'Barang Tidak Datang', icon: '🚫' },
  rusak: { label: 'Barang Rusak / Tidak Sesuai', icon: '💔' },
  tidak_lengkap: { label: 'Barang Tidak Lengkap', icon: '📉' },
};

function PoChecklist() {
  const { updateStok } = useSkus();
  const [items, setItems] = useState<PoCheckItem[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const r = localStorage.getItem('mma_po_inventory_check');
      if (r) {
        const data = JSON.parse(r);
        // Migrasi data lama: pastikan field baru ada
        return mergeUnion<any>('mma_po_inventory_check', data, []).map((d: any) => ({
          ...d,
          sku: d.sku || '',
          nama: d.nama || d.namaSku || '',
          qty: d.qty || 0,
          noPO: d.noPO || d.poNo || '',
          supplier: d.supplier || d.supplierNama || '',
          sampaiAt: d.sampaiAt || d.completedAt || '',
          // Data lama sempat auto-checked saat PO tiba; anggap belum diperiksa
          // kecuali sudah tercatat di Barang Masuk (synced).
          checked: !!d.synced,
          petugas: d.petugas || '',
          kendaraan: d.kendaraan || '',
          synced: !!d.synced,
        }));
      }
      return [];
    } catch { return []; }
  });

  /* ── Auto-sync ke Barang Masuk: POST /api/barang-masuk → mutasi_stok DB ── */
  const updateStokRef = useRef(updateStok);
  useEffect(() => { updateStokRef.current = updateStok; }, [updateStok]);
  const syncInFlightRef = useRef<Set<string>>(new Set());
  const syncToBarangMasuk = useCallback(async (item: PoCheckItem): Promise<boolean> => {
    const key = `${item.noPO}|${item.sku}`;
    if (item.synced || syncInFlightRef.current.has(key)) return false;
    syncInFlightRef.current.add(key);
    try {
      const res = await fetch('/api/barang-masuk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          produk: item.nama,
          jumlah: item.qty,
          supplier: item.supplier || '-',
          noPO: item.noPO,
          tanggal: todayLocal(),
        }),
      });
      if (res.ok) {
        const result = await res.json();
        // API mengembalikan duplicate=true jika No. PO + SKU sudah tercatat sebelumnya.
        if (!result.duplicate) void updateStokRef.current(item.sku, item.qty);
        setItems(prev => prev.map(i => (i.noPO === item.noPO && i.sku === item.sku)
          ? { ...i, checked: true, synced: true, updatedAt: Date.now() }
          : i));
        return true;
      }
      return false;
    } catch { return false; } finally {
      syncInFlightRef.current.delete(key);
    }
  }, []);

  const toggleCheck = (idx: number) => {
    const item = items[idx];
    if (!item || item.synced) return; // sudah masuk Barang Masuk: status final, tidak bisa diubah/konfirmasi ulang
    const willCheck = !item.checked;
    setItems(prev => prev.map((it, i) => i === idx ? { ...it, checked: willCheck } : it));
    // Centang per SKU = konfirmasi fisik; hanya setelah sukses baru masuk Barang Masuk/stok.
    if (willCheck) {
      setSyncFeedback(`Menyimpan ${item.sku} ke Barang Masuk…`);
      void syncToBarangMasuk(item).then(ok => {
        if (!ok) {
          setItems(prev => prev.map((it, i) => i === idx && !it.synced ? { ...it, checked: false } : it));
        }
        setSyncFeedback(ok
          ? `✅ ${item.sku} terkonfirmasi dan sudah dicatat ke Barang Masuk.`
          : `⚠️ Gagal mencatat ${item.sku}. Tidak ditandai diperiksa; silakan centang ulang untuk mencoba lagi.`);
      });
    } else {
      setSyncFeedback('');
    }
  };

  const [syncFeedback, setSyncFeedback] = useState('');

  // Tidak ada auto-sync saat checklist dimuat. Penambahan stok hanya dipicu
  // oleh konfirmasi manual per SKU melalui toggleCheck di atas.
  const removableCheckedCount = items.filter(i => i.checked && !i.synced).length;
  const clearChecked = () => {
    // Pertahankan item synced sebagai bukti permanen bahwa SKU sudah masuk Barang Masuk.
    const remaining = items.filter(i => i.synced || !i.checked);
    setItems(remaining);
    try { localStorage.setItem('mma_po_inventory_check', JSON.stringify(remaining)); } catch {}
  };
  useEffect(() => {
    const refresh = () => {
      try {
        const stored = JSON.parse(localStorage.getItem('mma_po_inventory_check') || '[]');
        if (Array.isArray(stored)) setItems(prev => {
          const merged = mergeUnion<PoCheckItem>('mma_po_inventory_check', prev, stored).map(i => ({ ...i, checked: !!i.synced }));
          return JSON.stringify(prev) === JSON.stringify(merged) ? prev : merged;
        });
      } catch { /* Retain the last checklist on malformed storage. */ }
    };
    window.addEventListener('shared-data-updated', refresh);
    window.addEventListener('storage', refresh);
    return () => { window.removeEventListener('shared-data-updated', refresh); window.removeEventListener('storage', refresh); };
  }, []);
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('mma_po_inventory_check') || '[]');
      const merged = mergeUnion<PoCheckItem>('mma_po_inventory_check', items, Array.isArray(stored) ? stored : []);
      const value = JSON.stringify(merged);
      if (localStorage.getItem('mma_po_inventory_check') !== value) {
        localStorage.setItem('mma_po_inventory_check', value);
        window.dispatchEvent(new CustomEvent('shared-data-updated', { detail: { key: 'mma_po_inventory_check' } }));
      }
    } catch { /* Do not erase existing data on a storage error. */ }
  }, [items]);

  /* ── Koreksi State ── */
  const [koreksiItem, setKoreksiItem] = useState<PoCheckItem | null>(null);
  const [koreksiJenis, setKoreksiJenis] = useState<KoreksiPO['jenisKoreksi']>('salah_datang');
  const [koreksiCatatan, setKoreksiCatatan] = useState('');
  const [koreksiSuccess, setKoreksiSuccess] = useState(false);
  const [koreksiVersion, setKoreksiVersion] = useState(0); // trigger re-memo

  // Cek koreksi yang sudah ada (anti double) — re-compute tiap koreksiVersion
  const existingKoreksi = useMemo(() => {
    try {
      const raw = localStorage.getItem(KOREKSI_STORAGE);
      if (!raw) return new Map<string, KoreksiPO>();
      const list: KoreksiPO[] = JSON.parse(raw);
      const map = new Map<string, KoreksiPO>();
      for (const k of list) {
        const key = `${k.noPO}|${k.sku}`;
        if (!map.has(key)) map.set(key, k);
      }
      return map;
    } catch { return new Map<string, KoreksiPO>(); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [koreksiVersion, items]);

  const submitKoreksi = () => {
    if (!koreksiItem) return;
    // Cek double — langsung dari localStorage (biar aman dari race condition)
    const key = `${koreksiItem.noPO}|${koreksiItem.sku}`;
    try {
      const raw = localStorage.getItem(KOREKSI_STORAGE) || '[]';
      const existingList: KoreksiPO[] = JSON.parse(raw);
      const alreadyExists = existingList.some(k => `${k.noPO}|${k.sku}` === key);
      if (alreadyExists) {
        setKoreksiItem(null);
        setKoreksiCatatan('');
        return; // sudah ada, jangan submit lagi
      }

      const record: KoreksiPO = {
        id: `koreksi-${Date.now()}`,
        noPO: koreksiItem.noPO,
        sku: koreksiItem.sku,
        namaSku: koreksiItem.nama,
        qty: koreksiItem.qty,
        supplierNama: koreksiItem.supplier,
        jenisKoreksi: koreksiJenis,
        catatan: koreksiCatatan.trim(),
        status: 'pending',
        diajukanOleh: 'Inventory',
        diajukanPada: new Date().toISOString(),
      };
      localStorage.setItem(KOREKSI_STORAGE, JSON.stringify([record, ...existingList]));
      setKoreksiVersion(v => v + 1); // trigger re-memo
      setKoreksiSuccess(true);
      setTimeout(() => { setKoreksiItem(null); setKoreksiCatatan(''); setKoreksiSuccess(false); }, 2000);
    } catch {}
  };

  // Group by noPO
  const grouped = useMemo(() => {
    const map = new Map<string, { items: PoCheckItem[]; supplier: string; petugas: string; kendaraan: string; sampaiAt: string; totalQty: number; checkedQty: number; syncedCount: number }>();
    for (const item of items) {
      const g = map.get(item.noPO) || { items: [], supplier: item.supplier, petugas: item.petugas || '', kendaraan: item.kendaraan || '', sampaiAt: item.sampaiAt, totalQty: 0, checkedQty: 0, syncedCount: 0 };
      g.items.push(item);
      g.totalQty += item.qty;
      if (item.checked) g.checkedQty += item.qty;
      if (item.synced) g.syncedCount += 1;
      map.set(item.noPO, g);
    }
    return Array.from(map.entries()).map(([noPO, data]) => ({ noPO, ...data }));
  }, [items]);

  const totalItems = items.length;
  const checkedItems = items.filter(i => i.checked).length;
  const progressPct = totalItems > 0 ? (checkedItems / totalItems) * 100 : 0;

  if (items.length === 0) return (
    <div>
      <div className="mb-1 h-1 w-16 rounded-full bg-gradient-to-r from-brand-500 to-brand-300" />
      <h2 className="text-lg font-bold text-slate-800 sm:text-xl">✅ PO Checklist</h2>
      <p className="mt-1 text-sm text-slate-500">PO yang tiba hanya masuk daftar pemeriksaan. Periksa fisik tiap SKU, lalu centang hanya barang yang benar-benar diterima; setelah konfirmasi, Barang Masuk dan stok akan tercatat.</p>
      <div className="mt-8 text-center py-12 text-slate-400">
        <p className="text-4xl mb-2">📋</p>
        <p className="font-semibold">Belum ada PO yang perlu dicek.</p>
        <p className="text-sm mt-1">PO yang sudah "Sampai di Gudang" dari Logistik akan muncul di sini.</p>
      </div>
    </div>
  );

  return (
    <div>
      <div className="mb-1 h-1 w-16 rounded-full bg-gradient-to-r from-brand-500 to-brand-300" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-800 sm:text-xl">✅ PO Checklist</h2>
          <p className="text-sm text-slate-500">{grouped.length} PO • {totalItems} SKU • {checkedItems} dicek</p>
        </div>
        <div className="flex gap-2">
          <button onClick={clearChecked} disabled={removableCheckedCount === 0} className="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-100 disabled:opacity-50">🗑 Hapus Dicek Non-Stok</button>
        </div>
      </div>
      {syncFeedback && <p className="mt-2 text-xs font-semibold text-emerald-700">{syncFeedback}</p>}

      {/* Progress bar */}
      <div className="mt-3 flex items-center gap-2">
        <div className="h-2 flex-1 rounded-full bg-slate-100 overflow-hidden">
          <div className="h-full rounded-full bg-emerald-400 transition-all duration-500" style={{ width: `${progressPct}%` }} />
        </div>
        <span className="text-xs font-semibold text-slate-500">{checkedItems}/{totalItems}</span>
      </div>

      {/* PO Groups */}
      <div className="mt-4 space-y-4">
        {grouped.map(g => {
          const poProgress = g.totalQty > 0 ? (g.checkedQty / g.totalQty) * 100 : 0;
          const isComplete = g.items.every(i => i.checked);
          return (
            <div key={g.noPO} className={`rounded-xl border bg-white p-4 transition ${isComplete ? 'border-emerald-300 bg-emerald-50/50' : 'border-slate-200'}`}>
              {/* Header PO */}
              <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <p className="font-mono font-bold text-indigo-700 text-sm">{g.noPO}</p>
                    {isComplete && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">✅ LENGKAP</span>}
                    {g.syncedCount > 0 && <span className="rounded-full bg-brand-100 px-2 py-0.5 text-[10px] font-bold text-brand-700">📥 {g.syncedCount}/{g.items.length} Masuk Stok</span>}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">{g.supplier}</p>
                </div>
                <div className="text-right text-xs">
                  <span className="text-slate-400">Tiba: </span>
                  <span className="text-slate-600">{g.sampaiAt ? new Date(g.sampaiAt).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-'}</span>
                </div>
              </div>

              {/* Info Petugas & Kendaraan */}
              <div className="grid grid-cols-2 gap-2 mb-3 text-xs bg-slate-50 rounded-lg p-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-amber-500">🛵</span>
                  <span className="text-slate-400">Petugas:</span>
                  <span className="font-semibold text-slate-700">{g.petugas || '-'}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-blue-500">🚛</span>
                  <span className="text-slate-400">Kendaraan:</span>
                  <span className="font-semibold text-slate-700">{g.kendaraan || '-'}</span>
                </div>
              </div>

              {/* Progress per PO */}
              <div className="flex items-center gap-2 mb-3">
                <div className="h-1.5 flex-1 rounded-full bg-slate-100 overflow-hidden">
                  <div className="h-full rounded-full bg-emerald-400 transition-all" style={{ width: `${poProgress}%` }} />
                </div>
                <span className="text-[10px] text-slate-400">{g.checkedQty}/{g.totalQty} pcs</span>
              </div>

              {/* SKU Checklist */}
              <div className="space-y-1">
                {g.items.map((item, idx) => {
                  const globalIdx = items.indexOf(item);
                  return (
                    <div
                      key={`${item.noPO}-${item.sku}-${idx}`}
                      className={`flex items-center gap-2 px-3 py-2 rounded-lg transition ${
                        item.synced ? 'cursor-default bg-emerald-50' : item.checked ? 'cursor-pointer bg-emerald-50' : 'cursor-pointer bg-white border border-slate-100 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={item.checked}
                        disabled={!!item.synced}
                        onChange={() => toggleCheck(globalIdx)}
                        title={item.synced ? 'Sudah tercatat di Barang Masuk; tidak bisa dikonfirmasi ulang' : 'Konfirmasi barang diterima untuk mencatat ke Barang Masuk'}
                        className="rounded accent-emerald-500 w-4 h-4 shrink-0 disabled:cursor-not-allowed disabled:opacity-70"
                      />
                      <span className="font-mono text-xs text-indigo-600 w-20 shrink-0">{item.sku}</span>
                      <span className={`text-xs flex-1 ${item.checked ? 'text-slate-400 line-through' : 'text-slate-700 font-medium'}`}>
                        {item.nama}
                      </span>
                      <span className={`text-xs font-bold shrink-0 ${item.checked ? 'text-emerald-600' : 'text-slate-600'}`}>
                        ×{item.qty}
                      </span>
                      {item.synced ? (
                        <span className="shrink-0 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-700" title="Sudah dicatat ke Barang Masuk">📥 Masuk Stok</span>
                      ) : item.checked ? (
                        <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-semibold text-amber-600 animate-pulse" title="Mencatat ke Barang Masuk... jika gagal, uncheck lalu cek ulang">⏳ Mencatat...</span>
                      ) : null}
                      <PoReceiptPhotos po={item.noPO} sku={item.sku} />
                      {/* Koreksi button — anti double */}
                      {(() => {
                        const koreksiKey = `${item.noPO}|${item.sku}`;
                        const sudah = existingKoreksi.get(koreksiKey);
                        if (sudah) {
                          const statusLabel: Record<string, string> = {
                            pending: '⏳ Pending',
                            retur: '↩️ Retur',
                            tukar: '🔄 Tukar',
                            selesai: '✅ Selesai',
                          };
                          return (
                            <span className="ml-1 shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[9px] font-semibold text-slate-500"
                              title={`${sudah.jenisKoreksi}: ${sudah.catatan || '-'}`}>
                              {statusLabel[sudah.status] || 'Dikoreksi'}
                            </span>
                          );
                        }
                        return (
                          <button
                            onClick={(e) => { e.preventDefault(); setKoreksiItem(item); setKoreksiJenis('salah_datang'); setKoreksiCatatan(''); setKoreksiSuccess(false); }}
                            className="ml-1 shrink-0 rounded-lg bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-500 hover:bg-red-100 transition"
                            title="Laporkan masalah dengan barang ini"
                          >
                            ⚠️ Koreksi
                          </button>
                        );
                      })()}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal Koreksi */}
      {koreksiItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setKoreksiItem(null)}>
          <div className="w-full max-w-sm rounded-2xl bg-white shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="border-b border-slate-200 px-5 py-4">
              <p className="text-sm font-bold text-red-600">⚠️ Koreksi Barang</p>
              <p className="mt-1 font-mono text-xs text-slate-500">{koreksiItem.noPO} — {koreksiItem.sku}</p>
              <p className="text-xs text-slate-600 mt-0.5">{koreksiItem.nama} ×{koreksiItem.qty}</p>
            </div>
            {koreksiSuccess ? (
              <div className="p-5 text-center">
                <p className="text-emerald-600 font-bold">✅ Koreksi berhasil dicatat!</p>
                <p className="text-xs text-slate-500 mt-1">Purchasing akan menindaklanjuti.</p>
              </div>
            ) : (
              <div className="p-5 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Jenis Koreksi</label>
                  <div className="space-y-1">
                    {Object.entries(JENIS_KOREKSI).map(([key, val]) => (
                      <label key={key} className={`flex items-center gap-2 rounded-lg px-3 py-2 cursor-pointer border text-xs transition ${
                        koreksiJenis === key ? 'border-red-300 bg-red-50' : 'border-slate-200 hover:border-red-200'
                      }`}>
                        <input type="radio" name="koreksiJenis" value={key} checked={koreksiJenis === key}
                          onChange={() => setKoreksiJenis(key as KoreksiPO['jenisKoreksi'])}
                          className="accent-red-500" />
                        <span>{val.icon} {val.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Catatan</label>
                  <textarea value={koreksiCatatan} onChange={e => setKoreksiCatatan(e.target.value)}
                    placeholder="Jelaskan detail masalah..."
                    rows={2} className="w-full rounded-xl border px-3 py-2 text-sm focus:border-red-500 focus:outline-none" />
                </div>
              </div>
            )}
            <div className="flex gap-2 border-t border-slate-200 px-5 py-3">
              <button onClick={() => setKoreksiItem(null)} className="flex-1 rounded-xl bg-slate-100 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-200">
                {koreksiSuccess ? 'Tutup' : 'Batal'}
              </button>
              {!koreksiSuccess && (
                <button onClick={submitKoreksi} className="flex-1 rounded-xl bg-red-500 py-2 text-sm font-bold text-white hover:bg-red-600">
                  ⚠️ Catat Koreksi
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
