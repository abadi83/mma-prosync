'use client';

import React, { useState } from 'react';
import { SkuTab } from './SkuTab';
import { PaketBesarTab } from './PaketBesarTab';
import { KontenSkuTab } from './KontenSkuTab';
import { SupplierTab } from './SupplierTab';
import { KategoriTab } from './KategoriTab';
import { TokoTab } from './TokoTab';
import { PelangganTab } from './PelangganTab';
import { FleetTab } from './FleetTab';
import TaskHargaDbTab from '@/app/components/TaskHargaDbTab';
import { SkuMpProductUpload } from './SkuMpProductUpload';
import { SkuProduksiTab } from './SkuProduksiTab';
import { SkuVarianTab } from './SkuVarianTab';
import { SkuBundlingTab } from './SkuBundlingTab';
import { SkuMpUploadRiwayat } from './SkuMpUploadRiwayat';
import { SkuLaporanHarga } from './SkuLaporanHarga';
import { SkuLaporanSinkron } from './SkuLaporanSinkron';
import { EVENT_UBAH_SKU } from './bukaUbahSku';
import { useEffect } from 'react';

type Tab = 'sku' | 'produksi' | 'varian' | 'bundling' | 'paketbesar' | 'konten' | 'supplier' | 'kategori' | 'toko' | 'taskharga' | 'pelanggan' | 'fleet' | 'uploadmp';

const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: 'sku', label: 'SKU', icon: '📦' },
  { key: 'produksi', label: 'SKU Produksi', icon: '🔧' },
  { key: 'varian', label: 'SKU Varian', icon: '🔗' },
  { key: 'bundling', label: 'SKU Bundling', icon: '🎁' },
  { key: 'uploadmp', label: 'Upload Produk MP', icon: '📥' },
  { key: 'paketbesar', label: 'Paket Besar', icon: '🚛' },
  { key: 'konten', label: 'Konten', icon: '📸' },
  { key: 'supplier', label: 'Supplier', icon: '🏭' },
  { key: 'kategori', label: 'Kategori', icon: '🏷️' },
  { key: 'toko', label: 'Toko Marketplace', icon: '🏬' },
  { key: 'taskharga', label: 'Task Harga', icon: '💲' },
  { key: 'pelanggan', label: 'Pelanggan', icon: '👥' },
  { key: 'fleet', label: 'Fleet', icon: '🚛' },
];

const TANPA_LABEL: Tab[] = ['uploadmp', 'produksi'];

export default function DataMasterPage() {
  const [tab, setTab] = useState<Tab>('sku');
  const [tokoList, setTokoList] = useState<{ id: string; nama: string; marketplace: string; persenFee?: number; feeLain?: number; feeNominal?: number; targetMargin?: number; pajakPersen?: number }[]>([]);

  useEffect(() => {
    fetch('/api/marketplace-toko')
      .then(r => (r.ok ? r.json() : []))
      .then(d => setTokoList(Array.isArray(d) ? d : []))
      .catch(() => setTokoList([]));
  }, []);

  /**
   * Pindah tab dari komponen lain (mis. tombol "Ubah komponen" di form Ubah SKU
   * yang menitipkan event `data-master-tab`). Tidak mengubah alur tab bawaan.
   */
  useEffect(() => {
    const pindah = (e: Event) => {
      const tujuan = (e as CustomEvent<{ tab?: Tab }>)?.detail?.tab;
      if (tujuan && TABS.some(t => t.key === tujuan)) setTab(tujuan);
    };
    window.addEventListener('data-master-tab', pindah);
    return () => window.removeEventListener('data-master-tab', pindah);
  }, []);

  /**
   * Shortcut buka form Ubah SKU dari komponen lain (mis. tombol "✏️ Edit Produk" di
   * daftar SKU marketplace). Event ini hanya sebagai jembatan: halaman pindah ke tab
   * 📦 SKU lalu meneruskan permintaannya — SkuTab yang membuka formnya.
   */
  useEffect(() => {
    const ubah = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (!detail) return;
      setTab('sku');
      const teruskan = () => window.dispatchEvent(new CustomEvent(EVENT_UBAH_SKU, { detail }));
      // Bila tab SKU baru dipasang, teruskan setelah komponennya selesai render.
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(teruskan);
      else setTimeout(teruskan, 0);
    };
    window.addEventListener(EVENT_UBAH_SKU, ubah);
    return () => window.removeEventListener(EVENT_UBAH_SKU, ubah);
  }, []);

  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
      <header className="rounded-3xl bg-gradient-to-br from-brand-700 via-brand-500 to-brand-300 p-5 text-white shadow-lg sm:p-7">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-brand-100 sm:text-sm">Master Data</p>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Data Master</h1>
        <p className="mt-1 text-sm text-brand-100 sm:text-base">Kelola SKU, supplier, toko marketplace, pelanggan, dan armada kendaraan.</p>
      </header>
      <nav className="flex gap-1 overflow-x-auto rounded-2xl bg-white p-1 shadow-sm" role="tablist">
        {TABS.map(t => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
            className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition sm:px-5 sm:text-sm ${tab === t.key ? 'bg-brand-500 text-white shadow' : 'text-slate-600 hover:bg-brand-50 hover:text-brand-700'}`}>
            <span aria-hidden="true" className="text-base sm:text-lg">{t.icon}</span><span className={TANPA_LABEL.includes(t.key) ? undefined : 'sr-only sm:not-sr-only'}>{t.label}</span>
          </button>
        ))}
      </nav>
      <section className="rounded-3xl border border-brand-100 bg-gradient-to-br from-brand-50/70 to-white p-5 shadow-sm sm:p-6">
        {tab === 'sku' && <SkuTab />}
        {tab === 'produksi' && <SkuProduksiTab tokoList={tokoList} />}
        {tab === 'varian' && <SkuVarianTab tokoList={tokoList} />}
        {tab === 'bundling' && <SkuBundlingTab tokoList={tokoList} />}
        {tab === 'uploadmp' && (
          <div className="space-y-4">
            <SkuMpProductUpload tokoList={tokoList} />
            <SkuMpUploadRiwayat />
            <SkuLaporanHarga tokoList={tokoList} />
            <SkuLaporanSinkron tokoList={tokoList} />
          </div>
        )}
        {tab === 'paketbesar' && <PaketBesarTab />}
        {tab === 'konten' && <KontenSkuTab />}
        {tab === 'supplier' && <SupplierTab />}
        {tab === 'kategori' && <KategoriTab />}
        {tab === 'toko' && <TokoTab />}
        {tab === 'taskharga' && <TaskHargaDbTab />}
        {tab === 'pelanggan' && <PelangganTab />}
        {tab === 'fleet' && <FleetTab />}
      </section>
    </main>
  );
}
