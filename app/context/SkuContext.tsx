'use client';

import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import { resolveSkuStok } from '@/app/lib/skuParent';

export interface SkuItem {
  createdAt?: string;
  id: string; sku: string; nama: string; grade: string; kodeSupplierVarian: string;
  statusEditGambar: string; statusUploadToko: string; supplier: string; kategori: string;
  /** Sub kategori (nama) — dipilih dari master kategori & sub kategori. */
  subKategori?: string;
  satuan: string; hargaModalLama: number; hargaBaru: number; hargaJual: number;
  diskonPersen: number; hargaDiskon: number;
  stok: number; minStok: number; aktif: number; perubahanHargaBeli: string;
  videoKonten: boolean; gambarToko: string;
  paketBesar: boolean;
  parentSku: string; tipeStok: 'share' | 'mandiri';
  /** TRUE bila SKU ini hasil produksi/rakitan (badge 🔧). */
  skuProduksi?: boolean;
  /** HPP hasil hitung komponen + jasa (khusus SKU produksi). */
  hppProduksi?: number;
  /** TRUE bila SKU ini SKU Varian gabungan (badge 🔗). */
  skuVarian?: boolean;
  /** HPP presisi hasil rekalkulasi SKU Varian. */
  hppVarian?: number;
  /** Harga jual SEBELUM rekalkulasi SKU Varian. */
  hargaJualLama?: number;
  /** Harga jual rekomendasi SKU Varian. */
  hargaJualBaru?: number;
  /** TRUE bila SKU ini SKU Bundling gabungan (badge 🎁). */
  skuBundling?: boolean;
}

const SYNC_INTERVAL = 60000; // 60 detik (sebelumnya 30s — hemat bandwidth 4700 SKU)
const API = '/api/sku-master';
/** Endpoint ringan: hanya menulis kolom stok satu SKU (bukan seluruh katalog). */
const STOK_API = '/api/sku-master/stok';

interface SkuContextType {
  skus: SkuItem[];
  setSkus: React.Dispatch<React.SetStateAction<SkuItem[]>>;
  getSku: (skuCode: string) => SkuItem | undefined;
  updateStok: (skuCode: string, delta: number) => Promise<void>;
  /** Set stok SKU secara mutlak (dipakai stok opname). Resolve ke SKU induk bila varian share. */
  setStok: (skuCode: string, stok: number) => Promise<boolean>;
  syncStatus: 'idle' | 'syncing' | 'error';
  lastSync: Date | null;
  forceSync: () => Promise<void>;
}

const SkuContext = createContext<SkuContextType>({
  skus: [], setSkus: () => {}, getSku: () => undefined, updateStok: async () => {},
  setStok: async () => false,
  syncStatus: 'idle', lastSync: null, forceSync: async () => {},
});

export function SkuProvider({ children }: { children: React.ReactNode }) {
  const [skus, setSkus] = useState<SkuItem[]>([]);
  /** Setter mentah (tanpa auto-POST katalog) — untuk update lokal pasca-respons server. */
  const setSkusLocal = setSkus;
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'error'>('idle');
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const isHydrated = useRef(false);
  const syncTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const pendingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchSku = useCallback(async () => {
    const res = await fetch(`${API}?t=${Date.now()}`);
    if (!res.ok) throw new Error('fetch failed');
    return (await res.json()) as SkuItem[];
  }, []);

  const load = useCallback(async () => {
    setSyncStatus('syncing');
    try {
      const data = await fetchSku();
      setSkus(data);
      setLastSync(new Date());
      setSyncStatus('idle');
    } catch {
      setSyncStatus('error');
    } finally {
      isHydrated.current = true;
    }
  }, [fetchSku]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    syncTimer.current = setInterval(() => {
      // Skip polling saat tab tersembunyi (hemat bandwidth + CPU)
      if (typeof document !== 'undefined' && document.hidden) return;
      load();
    }, SYNC_INTERVAL);
    return () => { if (syncTimer.current) clearInterval(syncTimer.current); };
  }, [load]);

  /**
   * Setter yang dipakai halaman master (upload/edit SKU). Menulis ke state lalu
   * mengirim ke server. Yang dikirim HANYA baris yang benar-benar berubah —
   * versi lama mengirim SELURUH katalog (4700 SKU = 4700 upsert per simpan),
   * sehingga satu perubahan kecil pun bisa gagal di tengah dan stok setengah
   * tersimpan tanpa pesan error.
   */
  const wrappedSetSkus: typeof setSkus = useCallback((updater) => {
    setSkus(prev => {
      const next = typeof updater === 'function' ? (updater as (p: SkuItem[]) => SkuItem[])(prev) : updater;
      const sebelum = new Map(prev.map(s => [s.sku, s]));
      const berubah = next.filter(s => {
        const old = sebelum.get(s.sku);
        return !old || JSON.stringify(old) !== JSON.stringify(s);
      });
      if (berubah.length === 0) return next;
      if (pendingTimer.current) clearTimeout(pendingTimer.current);
      pendingTimer.current = setTimeout(() => {
        fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(berubah) })
          .then(res => {
            if (!res.ok) console.error('[SkuContext] gagal menyimpan SKU:', res.status, berubah.map(b => b.sku).slice(0, 5));
          })
          .catch(() => {});
      }, 800);
      return next;
    });
  }, []);

  const getSku = useCallback((skuCode: string) => skus.find(s => s.sku === skuCode), [skus]);

  /* ── Update stok per-SKU ──────────────────────────────────────────────
     Versi lama: menghitung `target.stok + delta` dari closure `skus` (bisa
     basi) lalu PUT seluruh data SKU + `load()` penuh → delta hilang saat
     beberapa perubahan berjalan beruntun (lost update).
     Sekarang: delta/absolut dikirim ke endpoint ringan, server menghitung
     secara atomik, dan state lokal diperbarui memakai nilai hasil server.  */
  const applyStok = useCallback(async (
    skuCode: string,
    payload: { stok?: number; delta?: number },
  ): Promise<boolean> => {
    const item = skus.find(s => s.sku === skuCode);
    // Resolve ke SKU induk bila varian share stok
    const targetSku = item ? resolveSkuStok(item.sku, item.parentSku, item.tipeStok) : skuCode;
    try {
      const res = await fetch(STOK_API, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sku: targetSku, ...payload }),
      });
      if (!res.ok) {
        console.error('[SkuContext] gagal update stok', targetSku, await res.text().catch(() => ''));
        return false;
      }
      const json = await res.json().catch(() => null);
      const updated = json?.updated?.[0];
      if (updated?.sku) {
        setSkusLocal(prev => prev.map(s => s.sku === updated.sku ? { ...s, stok: Number(updated.stok) } : s));
      } else {
        void load();
      }
      return true;
    } catch {
      return false;
    }
  }, [skus, load]);

  const updateStok = useCallback(async (skuCode: string, delta: number) => {
    if (!delta) return;
    await applyStok(skuCode, { delta });
  }, [applyStok]);

  const setStok = useCallback(async (skuCode: string, stok: number) => {
    return applyStok(skuCode, { stok: Math.max(0, Math.trunc(Number(stok) || 0)) });
  }, [applyStok]);

  const forceSync = useCallback(async () => { await load(); }, [load]);

  return (
    <SkuContext.Provider value={{ skus, setSkus: wrappedSetSkus, getSku, updateStok, setStok, syncStatus, lastSync, forceSync }}>
      {children}
    </SkuContext.Provider>
  );
}

export function useSkus() { return useContext(SkuContext); }
