'use client';
import { todayLocal } from '@/app/lib/dateLocal';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useAkuntansi } from '@/app/context/AkuntansiContext';
import BuktiBayarUpload from '@/app/components/BuktiBayarUpload';
import type { BuktiBayar, OcrResult } from '@/app/types';
import { fetchMpSummary } from '@/app/lib/marketplaceOrdersClient';
import { bisaCairkan, loadPencairan, normalizeTokoKey, savePencairan, totalPencairan, PENCAIRAN_STORAGE, type PencairanEntry } from '@/app/lib/pencairan';
import { recordActivity } from '@/app/lib/recordActivity';
import { readTombstones, applyTombstones, addTombstones, type Tombstone } from '@/app/lib/tombstones';
import { useSyncedStorage } from '@/app/hooks/useSyncedStorage';
import { storageGetRaw, setJSON } from '@/app/lib/idbStorage';
import { paymentRemaining, paymentAmountError } from '@/app/lib/paymentGuard';
import HapusDataTab from './HapusDataTab';

/* ================================================================ */
/* Types (shared key dengan Purchasing)                              */
/* ================================================================ */
type MetodeBayar = 'cash' | 'transfer' | 'dp' | 'kontrabon';
interface HppPurchase {
  id: string; noPO: string; sku: string; namaSku: string;
  supplierId: string; supplierNama: string; qty: number; hargaBeli: number;
  total: number; metodeBayar: MetodeBayar; dibayar: number; sisaTagihan: number;
  tanggal: string; jatuhTempo: string; lunas: boolean;
  petugasLogistik?: string;  // Nama petugas logistik yang menjemput PO (untuk cash: yg talangi dulu)
  dibayarKePetugas?: boolean; // Finance sudah reimburs ke petugas?
  dikoreksi?: boolean;   // PO pernah dikoreksi di Pembelian (harga/qty/foto)
  koreksiPada?: string;  // waktu koreksi terakhir
  fotoBase64?: string;   // foto nota dari Pembelian (untuk dilihat di Keuangan)
  namaFileFoto?: string;
  updatedAt?: number;    // timestamp edit → merge sync pilih versi terbaru (anti ketimpa)
}

const HPP_STORAGE = 'mma_hpp_purchases';

interface BiayaOp {
  id: string; deskripsi: string; kategori: string; jumlah: number; tanggal: string;
}
const BIAYA_STORAGE = 'mma_biaya_operasional';

interface OpexPurchase {
  id: string; namaItem: string; kategori: string; total: number; tanggal: string;
}
const OPEX_STORAGE = 'mma_opex_purchases';

/* ── Payment History Record ── */
interface PaymentRecord {
  id: string;
  poId: string;
  noPO: string;
  supplierNama: string;
  jumlahDibayar: number;
  sisaSebelum: number;
  sisaSesudah: number;
  metode: string;
  nomorRef: string;
  catatan: string;
  tanggalBayar: string;
  dibayarOleh: string;
}
const PAYMENT_STORAGE = 'mma_payment_history';
const BUKTI_STORAGE = 'mma_bukti_bayar';

/* ================================================================ */
/* Helpers                                                           */
/* ================================================================ */
function useLocalStorage<T>(key: string, fallback: T): [T, React.Dispatch<React.SetStateAction<T>>] {
  return useSyncedStorage(key, fallback);
}

const METODE_OPTIONS = [
  { value: 'cash', label: 'Cash / Tunai', icon: '💵' },
  { value: 'transfer', label: 'Transfer Bank', icon: '🏦' },
  { value: 'cek', label: 'Cek / Giro', icon: '📝' },
];

/* ================================================================ */
/* Tab type                                                          */
/* ================================================================ */
type Tab = 'pembayaran' | 'penjualan-lain' | 'aruskas' | 'pencairan' | 'riwayat' | 'arsip' | 'refund' | 'hapus';

const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: 'pembayaran', label: 'Pembayaran PO', icon: '💳' },
  { key: 'penjualan-lain', label: 'Penjualan Lain', icon: '💵' },
  { key: 'aruskas', label: 'Arus Kas', icon: '📈' },
  { key: 'pencairan', label: 'Pencairan MP', icon: '💸' },
  { key: 'riwayat', label: 'Riwayat Bayar', icon: '📋' },
  { key: 'arsip', label: 'Arsip Bukti', icon: '🗄️' },
  { key: 'refund', label: 'Refund / Koreksi', icon: '↩️' },
  { key: 'hapus', label: 'Hapus Data', icon: '🗑️' },
];

/* ================================================================ */
/* Main Page                                                         */
/* ================================================================ */
export default function KeuanganPage() {
  const [tab, setTab] = useState<Tab>('pembayaran');

  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
      <header className="rounded-3xl bg-gradient-to-br from-indigo-700 via-indigo-500 to-indigo-300 p-5 text-white shadow-lg sm:p-7">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-indigo-100 sm:text-sm">Finance</p>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Keuangan</h1>
        <p className="mt-1 text-sm text-indigo-100 sm:text-base">Pembayaran PO, arus kas, dan riwayat pembayaran supplier.</p>
      </header>

      {/* Saldo Kas */}
      <SaldoKas />

      <nav className="flex gap-1 overflow-x-auto rounded-2xl bg-white p-1 shadow-sm" role="tablist">
        {TABS.map(t => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
            className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition sm:px-5 sm:text-sm ${
              tab === t.key ? 'bg-indigo-500 text-white shadow' : 'text-slate-600 hover:bg-indigo-50 hover:text-indigo-700'
            }`}>
            <span className="text-base sm:text-lg">{t.icon}</span>
            <span className="hidden sm:inline">{t.label}</span>
          </button>
        ))}
      </nav>

      <section className="card-blue">
        {tab === 'pembayaran' && <PembayaranTab />}
        {tab === 'penjualan-lain' && <PenjualanLainTab />}
        {tab === 'aruskas' && <ArusKasTab />}
        {tab === 'pencairan' && <PencairanTab />}
        {tab === 'riwayat' && <RiwayatTab />}
        {tab === 'arsip' && <ArsipBuktiTab />}
        {tab === 'refund' && <RefundTab />}
        {tab === 'hapus' && <HapusDataTab />}
      </section>
    </main>
  );
}

/* ================================================================ */
/* Saldo Kas — Kas Besar + Kas Kecil                                 */
/* ================================================================ */
const KAS_KECIL_STORAGE = 'mma_kas_kecil';

interface KasKecilEntry {
  id: string;
  tanggal: string;
  jumlah: number;
  jenis: 'masuk' | 'keluar';
  keterangan: string;
  sumber: string; // 'refund', 'penjualan', 'operasional', 'manual'
}

function SaldoKas() {
  const [saldoAwal, setSaldoAwal] = useState(0);
  const [kasKecilList, setKasKecilList] = useState<KasKecilEntry[]>([]);
  const [kasBesarMasukList, setKasBesarMasukList] = useState<any[]>([]);
  const [kasBesarKeluarList, setKasBesarKeluarList] = useState<any[]>([]);
  const [kasFilter, setKasFilter] = useState<'semua' | 'besar' | 'kecil'>('semua');
  const [pencairan, setPencairan] = useState<PencairanEntry[]>([]);
  const [mpOrders, setMpOrders] = useState<any[]>([]);
  const [mounted, setMounted] = useState(false);
  const [showTambah, setShowTambah] = useState(false);
  const [showTambahKB, setShowTambahKB] = useState(false);
  const [formKK, setFormKK] = useState({ jumlah: '', jenis: 'masuk' as 'masuk' | 'keluar', keterangan: '' });
  const [formKB, setFormKB] = useState({ jumlah: '', jenis: 'masuk' as 'masuk' | 'keluar', keterangan: '' });

  useEffect(() => {
    try {
      const modalRaw = localStorage.getItem('mma_modal');
      if (modalRaw) {
        const modalList = JSON.parse(modalRaw);
        setSaldoAwal(modalList.reduce((s: number, m: any) => s + (m.jumlah || 0), 0));
      }
      const tombs = readTombstones();
      const kk = localStorage.getItem(KAS_KECIL_STORAGE);
      if (kk) setKasKecilList(applyTombstones(KAS_KECIL_STORAGE, JSON.parse(kk), tombs));
      const kb = localStorage.getItem('mma_kas_besar_masuk');
      if (kb) setKasBesarMasukList(applyTombstones('mma_kas_besar_masuk', JSON.parse(kb), tombs));
      const kbk = localStorage.getItem('mma_kas_besar_keluar');
      if (kbk) setKasBesarKeluarList(applyTombstones('mma_kas_besar_keluar', JSON.parse(kbk), tombs));
    } catch {}
    setPencairan(loadPencairan());
    fetchMpSummary().then(setMpOrders).catch(() => {});
    const onUpdate = () => {
      setPencairan(loadPencairan());
      try {
        const tombs = readTombstones();
        const kk = localStorage.getItem(KAS_KECIL_STORAGE);
        if (kk) setKasKecilList(applyTombstones(KAS_KECIL_STORAGE, JSON.parse(kk), tombs));
        const kb = localStorage.getItem('mma_kas_besar_masuk');
        if (kb) setKasBesarMasukList(applyTombstones('mma_kas_besar_masuk', JSON.parse(kb), tombs));
        const kbk = localStorage.getItem('mma_kas_besar_keluar');
        if (kbk) setKasBesarKeluarList(applyTombstones('mma_kas_besar_keluar', JSON.parse(kbk), tombs));
      } catch {}
    };
    window.addEventListener('pencairan-updated', onUpdate);
    window.addEventListener('storage', onUpdate);
    window.addEventListener('refresh-laporan', onUpdate);
    window.addEventListener('refund-updated', onUpdate);
    window.addEventListener('kas-kecil-updated', onUpdate);
    setMounted(true);
    return () => {
      window.removeEventListener('pencairan-updated', onUpdate);
      window.removeEventListener('storage', onUpdate);
      window.removeEventListener('refresh-laporan', onUpdate);
      window.removeEventListener('refund-updated', onUpdate);
      window.removeEventListener('kas-kecil-updated', onUpdate);
    };
  }, []);

  // Hitung saldo kas kecil
  const kasKecil = kasKecilList.reduce((s, e) => s + (e.jenis === 'masuk' ? e.jumlah : -e.jumlah), 0);

  // Total pengeluaran dari Kas Besar
  // (dihitung ulang tiap render supaya refund/tombstone pembayaran langsung kelihatan di saldo)
  const totalPengeluaran = (() => {
    try {
      let keluar = 0;
      const payments = applyTombstones('mma_payment_history', JSON.parse(localStorage.getItem('mma_payment_history') || '[]'), readTombstones());
      keluar += payments.reduce((s: number, p: any) => s + (p.jumlahDibayar || 0), 0);
      const biaya = JSON.parse(localStorage.getItem('mma_biaya_operasional') || '[]');
      keluar += biaya.reduce((s: number, b: any) => s + (b.jumlah || 0), 0);
      const opex = JSON.parse(localStorage.getItem('mma_opex_purchases') || '[]');
      keluar += opex.reduce((s: number, o: any) => s + (o.total || 0), 0);
      return keluar;
    } catch { return 0; }
  })();

  const totalPencairanSum = totalPencairan(pencairan);
  // Uang yang bisa dicairkan dari marketplace = Pendapatan Kotor − Fee (= HPP + Keuntungan)
  const mpNet = mpOrders.reduce((s: number, o: any) => s + ((o.pendapatanKotor || 0) - (o.totalBiaya || 0)), 0);
  const saldoMP = mpNet - totalPencairanSum; // masih di akun marketplace

  // Refund PO (koreksi) yang dikonfirmasi masuk Kas Besar — uang balik dari supplier
  const refundBesar = (() => {
    try {
      const rf = JSON.parse(localStorage.getItem('mma_koreksi_refund') || '[]');
      return rf.filter((r: any) => r.status === 'selesai' && r.tujuanKas === 'besar')
        .reduce((s: number, r: any) => s + (r.nilaiRefund || 0), 0);
    } catch { return 0; }
  })();
  const refundBesarList = (() => {
    try {
      const rf = JSON.parse(localStorage.getItem('mma_koreksi_refund') || '[]');
      return rf.filter((r: any) => r.status === 'selesai' && r.tujuanKas === 'besar');
    } catch { return []; }
  })();

  // Penjualan transfer & setoran → eksplisit masuk Kas Besar; keluar manual mengurangi
  const totalKasBesarMasuk = kasBesarMasukList.reduce((s: number, e: any) => s + (e.jumlah || 0), 0);
  const totalKasBesarKeluar = kasBesarKeluarList.reduce((s: number, e: any) => s + (e.jumlah || 0), 0);

  const kasBesar = saldoAwal - totalPengeluaran - totalKasBesarKeluar + totalPencairanSum + refundBesar + totalKasBesarMasuk; // pencairan, refund, penjualan transfer & setoran masuk ke Kas Besar
  const totalSaldo = kasBesar + kasKecil + saldoMP;

  /* ── Atur Kas Besar: setoran / pengambilan manual ── */
  const tambahKasBesar = () => {
    const jml = Math.round(+formKB.jumlah || 0);
    if (jml <= 0) return;
    const ket = formKB.keterangan.trim();
    try {
      if (formKB.jenis === 'masuk') {
        const kb = JSON.parse(localStorage.getItem('mma_kas_besar_masuk') || '[]');
        kb.unshift({ id: `kb-manual-${Date.now()}`, tanggal: todayLocal(), jumlah: jml, sumber: 'manual', keterangan: ket ? `Setoran: ${ket}` : 'Setoran modal / top-up Kas Besar' });
        localStorage.setItem('mma_kas_besar_masuk', JSON.stringify(kb));
      } else {
        const kbk = JSON.parse(localStorage.getItem('mma_kas_besar_keluar') || '[]');
        kbk.unshift({ id: `kbk-manual-${Date.now()}`, tanggal: todayLocal(), jumlah: jml, keterangan: ket || 'Pengambilan manual Kas Besar' });
        localStorage.setItem('mma_kas_besar_keluar', JSON.stringify(kbk));
      }
    } catch {}
    window.dispatchEvent(new Event('kas-kecil-updated'));
    setShowTambahKB(false);
    setFormKB({ jumlah: '', jenis: 'masuk', keterangan: '' });
  };

  const hapusKasBesarKeluar = (entry: any) => {
    if (!window.confirm(`Hapus pengeluaran manual Kas Besar "${entry.keterangan}" Rp ${entry.jumlah.toLocaleString('id-ID')}?`)) return;
    const next = kasBesarKeluarList.filter(e => e.id !== entry.id);
    setKasBesarKeluarList(next);
    try {
      localStorage.setItem('mma_kas_besar_keluar', JSON.stringify(next));
      addTombstones([{ id: entry.id, kind: 'kasbesarkeluar' }]);
    } catch {}
    window.dispatchEvent(new Event('kas-kecil-updated'));
  };

  // ── Riwayat uang masuk (Kas Besar & Kas Kecil) ──
  const riwayatMasuk = (() => {
    const rows: any[] = [
      ...kasBesarMasukList.map((e: any) => ({
        id: `kb-${e.id || Math.random()}`, entryId: e.id, tanggal: e.tanggal || '',
        sumber: e.sumber === 'penjualan' ? '💳 Penjualan Transfer' : e.sumber === 'penjualan-lain' ? '🧾 Penjualan Lain' : '🏦 Setoran Manual',
        ket: e.keterangan || '', jumlah: e.jumlah || 0, kas: 'besar',
      })),
      ...kasKecilList.filter((e: any) => e.jenis === 'masuk').map((e: any) => ({
        id: `kk-${e.id || Math.random()}`, entryId: e.id, tanggal: e.tanggal || '',
        sumber: e.sumber === 'penjualan' ? '💵 Penjualan Cash' : e.sumber === 'refund' ? '↩️ Refund' : e.sumber === 'penjualan-lain' ? '🧾 Penjualan Lain' : '✍️ Manual',
        ket: e.keterangan || '', jumlah: e.jumlah || 0, kas: 'kecil',
      })),
      ...pencairan.map((p: any) => ({
        id: `pc-${p.id || Math.random()}`, tanggal: p.tanggal || '',
        sumber: '🏧 Pencairan MP', ket: p.tokoNama || '', jumlah: p.jumlah || 0, kas: 'besar',
      })),
      ...refundBesarList.map((r: any) => ({
        id: `rf-${r.id || Math.random()}`, tanggal: r.tanggal || '',
        sumber: '↩️ Refund Supplier', ket: r.noPO || '', jumlah: r.nilaiRefund || 0, kas: 'besar',
      })),
    ];
    return rows
      .filter(r => kasFilter === 'semua' || r.kas === kasFilter)
      .sort((a, b) => String(b.tanggal).localeCompare(String(a.tanggal)));
  })();

  /* Hapus satu entry uang masuk (permanen lintas perangkat via tombstone) */
  const hapusRiwayatMasuk = (row: any) => {
    if (!row || !row.entryId) return;
    if (!window.confirm(`Hapus "${row.ket || row.sumber}" dari riwayat ${row.kas === 'besar' ? 'Kas Besar' : 'Kas Kecil'}?\nSaldo akan menyesuaikan otomatis.`)) return;
    try {
      if (row.kas === 'kecil') {
        const next = kasKecilList.filter((e: any) => e.id !== row.entryId);
        setKasKecilList(next);
        localStorage.setItem(KAS_KECIL_STORAGE, JSON.stringify(next));
        addTombstones([{ id: row.entryId, kind: 'kaskecil' }]);
        window.dispatchEvent(new Event('kas-kecil-updated'));
      } else {
        const next = kasBesarMasukList.filter((e: any) => e.id !== row.entryId);
        setKasBesarMasukList(next);
        localStorage.setItem('mma_kas_besar_masuk', JSON.stringify(next));
        addTombstones([{ id: row.entryId, kind: 'kasbesar' }]);
      }
    } catch {}
  };

  const tambahKasKecil = () => {
    const jml = +formKK.jumlah || 0;
    if (jml <= 0) return;
    const entry: KasKecilEntry = {
      id: `kk-${Date.now()}`,
      tanggal: todayLocal(),
      jumlah: jml,
      jenis: formKK.jenis,
      keterangan: formKK.keterangan.trim() || (formKK.jenis === 'masuk' ? 'Tambah Kas Kecil' : 'Ambil Kas Kecil'),
      sumber: 'manual',
    };
    const updated = [entry, ...kasKecilList];
    setKasKecilList(updated);
    localStorage.setItem(KAS_KECIL_STORAGE, JSON.stringify(updated));
    recordActivity([{ modul: 'keuangan', aksi: 'kas-kecil', refLabel: entry.keterangan, detail: { jumlah: jml, jenis: entry.jenis } }]);
    setShowTambah(false);
    setFormKK({ jumlah: '', jenis: 'masuk', keterangan: '' });
  };

  if (!mounted) return null;

  const fmt = (n: number) => `Rp ${n.toLocaleString('id-ID')}`;

  return (
    <div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-center">
          <p className="text-[10px] text-emerald-500 uppercase">Kas Besar</p>
          <p className={`text-sm font-bold ${kasBesar >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>{fmt(kasBesar)}</p>
          <p className="text-[9px] text-emerald-400">Modal + Pencairan + Refund + Jualan − Pengeluaran</p>
          <button onClick={() => setShowTambahKB(!showTambahKB)}
            className="mt-1 text-[9px] text-emerald-500 hover:text-emerald-700 underline">
            {showTambahKB ? 'Tutup' : '+ Atur'}
          </button>
        </div>
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-center">
          <p className="text-[10px] text-amber-500 uppercase">Kas Kecil</p>
          <p className="text-sm font-bold text-amber-700">{fmt(kasKecil)}</p>
          <button onClick={() => setShowTambah(!showTambah)}
            className="mt-1 text-[9px] text-amber-500 hover:text-amber-700 underline">
            {showTambah ? 'Tutup' : '+ Atur'}
          </button>
        </div>
        <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-center">
          <p className="text-[10px] text-red-500 uppercase">Pengeluaran</p>
          <p className="text-sm font-bold text-red-600">{fmt(totalPengeluaran)}</p>
          <p className="text-[9px] text-red-400">PO + OPEX + Biaya</p>
        </div>
        <div className="rounded-xl bg-sky-50 border border-sky-200 p-3 text-center">
          <p className="text-[10px] text-sky-500 uppercase">Saldo MP</p>
          <p className="text-sm font-bold text-sky-700">{fmt(saldoMP)}</p>
          <p className="text-[9px] text-sky-400">Belum Dicairkan</p>
        </div>
        <div className={`rounded-xl border p-3 text-center ${totalSaldo >= 0 ? 'bg-blue-50 border-blue-200' : 'bg-red-100 border-red-300'}`}>
          <p className="text-[10px] text-slate-500 uppercase">Total Saldo</p>
          <p className={`text-sm font-bold ${totalSaldo >= 0 ? 'text-blue-700' : 'text-red-700'}`}>{fmt(totalSaldo)}</p>
          <p className="text-[9px] text-slate-400">Besar + Kecil + Saldo MP</p>
        </div>
      </div>

      {/* ── Riwayat Uang Masuk (Kas Besar & Kas Kecil) ── */}
      <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-bold text-slate-700">📥 Riwayat Uang Masuk</p>
          <div className="flex gap-1">
            {(['semua', 'besar', 'kecil'] as const).map(k => (
              <button key={k} onClick={() => setKasFilter(k)}
                className={`rounded-lg px-2 py-1 text-[10px] font-semibold ${kasFilter === k ? 'bg-indigo-500 text-white' : 'bg-slate-100 text-slate-500 hover:bg-indigo-50'}`}>
                {k === 'semua' ? 'Semua' : k === 'besar' ? '🏦 Kas Besar' : '🟡 Kas Kecil'}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-2 max-h-72 overflow-y-auto">
          <table className="w-full text-left text-[11px]">
            <thead className="sticky top-0 bg-white">
              <tr className="text-slate-400 uppercase text-[9px]">
                <th className="py-1.5 pr-2 font-semibold">Tanggal</th>
                <th className="py-1.5 pr-2 font-semibold">Sumber</th>
                <th className="py-1.5 pr-2 font-semibold">Keterangan</th>
                <th className="py-1.5 pr-2 font-semibold">Kas</th>
                <th className="py-1.5 font-semibold text-right">Jumlah</th>
                <th className="py-1.5 pl-2 font-semibold text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {riwayatMasuk.length === 0 ? (
                <tr><td colSpan={6} className="py-4 text-center text-slate-300">Belum ada uang masuk tercatat.</td></tr>
              ) : (
                riwayatMasuk.map(r => (
                  <tr key={r.id}>
                    <td className="py-1.5 pr-2 text-slate-500 whitespace-nowrap">{r.tanggal}</td>
                    <td className="py-1.5 pr-2 text-slate-600">{r.sumber}</td>
                    <td className="py-1.5 pr-2 text-slate-500 truncate max-w-[200px]" title={r.ket}>{r.ket}</td>
                    <td className="py-1.5 pr-2">
                      {r.kas === 'besar'
                        ? <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-700">🏦 Besar</span>
                        : <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-semibold text-amber-700">🟡 Kecil</span>}
                    </td>
                    <td className="py-1.5 text-right font-bold text-emerald-600">{fmt(r.jumlah)}</td>
                    <td className="py-1.5 pl-2 text-center">
                      {r.entryId ? (
                        <button onClick={() => hapusRiwayatMasuk(r)} title="Hapus entry ini" className="text-red-300 hover:text-red-600 text-xs">🗑</button>
                      ) : (
                        <span className="text-slate-200">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Form Tambah/Ambil Kas Kecil */}
      {showTambah && (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3">
          <p className="text-xs font-semibold text-amber-700 mb-2">💰 Atur Kas Kecil</p>
          <div className="flex gap-2 items-end">
            <div>
              <label className="block text-[10px] text-slate-500 mb-0.5">Jumlah</label>
              <input type="number" value={formKK.jumlah} onChange={e => setFormKK(p => ({ ...p, jumlah: e.target.value }))}
                className="w-32 rounded-lg border px-2 py-1 text-xs font-bold" placeholder="0" />
            </div>
            <div>
              <label className="block text-[10px] text-slate-500 mb-0.5">Jenis</label>
              <select value={formKK.jenis} onChange={e => setFormKK(p => ({ ...p, jenis: e.target.value as 'masuk' | 'keluar' }))}
                className="rounded-lg border px-2 py-1 text-xs">
                <option value="masuk">📥 Masuk</option>
                <option value="keluar">📤 Keluar</option>
              </select>
            </div>
            <div className="flex-1">
              <label className="block text-[10px] text-slate-500 mb-0.5">Keterangan</label>
              <input type="text" value={formKK.keterangan} onChange={e => setFormKK(p => ({ ...p, keterangan: e.target.value }))}
                className="w-full rounded-lg border px-2 py-1 text-xs" placeholder="contoh: Refund, Penjualan cash..." />
            </div>
            <button onClick={tambahKasKecil} className="rounded-lg bg-amber-500 px-3 py-1 text-xs font-bold text-white hover:bg-amber-600">Simpan</button>
          </div>
        </div>
      )}

      {/* Form Atur Kas Besar: setoran / pengambilan manual */}
      {showTambahKB && (
        <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
          <p className="text-xs font-semibold text-emerald-700 mb-2">🏦 Atur Kas Besar — setoran modal / pengambilan manual (mis. bayar PO pakai uang pribadi)</p>
          <div className="flex gap-2 items-end">
            <div>
              <label className="block text-[10px] text-slate-500 mb-0.5">Jumlah</label>
              <input type="number" value={formKB.jumlah} onChange={e => setFormKB(p => ({ ...p, jumlah: e.target.value }))}
                className="w-32 rounded-lg border px-2 py-1 text-xs font-bold" placeholder="0" />
            </div>
            <div>
              <label className="block text-[10px] text-slate-500 mb-0.5">Jenis</label>
              <select value={formKB.jenis} onChange={e => setFormKB(p => ({ ...p, jenis: e.target.value as 'masuk' | 'keluar' }))}
                className="rounded-lg border px-2 py-1 text-xs">
                <option value="masuk">📥 Setoran Masuk</option>
                <option value="keluar">📤 Ambil / Bayar Manual</option>
              </select>
            </div>
            <div className="flex-1">
              <label className="block text-[10px] text-slate-500 mb-0.5">Keterangan</label>
              <input type="text" value={formKB.keterangan} onChange={e => setFormKB(p => ({ ...p, keterangan: e.target.value }))}
                className="w-full rounded-lg border px-2 py-1 text-xs" placeholder="cth: setoran bos Rp 5jt, bayar PO pakai uang pribadi..." />
            </div>
            <button onClick={tambahKasBesar} className="rounded-lg bg-emerald-500 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-600">Simpan</button>
          </div>
        </div>
      )}

      {/* ── Keluar Kas Besar (Manual) ── */}
      {kasBesarKeluarList.length > 0 && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-sm font-bold text-slate-700">📤 Keluar Kas Besar (Manual)</p>
          <table className="mt-2 w-full text-left text-[11px]">
            <tbody className="divide-y divide-slate-50">
              {kasBesarKeluarList.map(e => (
                <tr key={e.id}>
                  <td className="py-1.5 pr-2 text-slate-500 whitespace-nowrap">{e.tanggal}</td>
                  <td className="py-1.5 pr-2 text-slate-600 truncate max-w-[220px]" title={e.keterangan}>{e.keterangan || '-'}</td>
                  <td className="py-1.5 pr-2 text-right font-bold text-red-500">− Rp {e.jumlah.toLocaleString('id-ID')}</td>
                  <td className="py-1.5 pl-2 text-center"><button onClick={() => hapusKasBesarKeluar(e)} title="Hapus" className="text-red-300 hover:text-red-600 text-xs">🗑</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Peringatan saldo minus */}
      {kasBesar < 0 && (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">
          ⚠️ <strong>Kas Besar minus {fmt(Math.abs(kasBesar))}</strong> — artinya pengeluaran (bayar PO/biaya) lebih besar dari uang masuk Kas Besar. Kalau pembayarannya pakai uang pribadi/sumber lain, catat lewat <strong>+ Atur Kas Besar</strong> → 📥 Setoran Masuk supaya saldo sesuai kenyataan.
        </p>
      )}
    </div>
  );
}

/* ================================================================ */
/* TAB: Pencairan Saldo Marketplace → Kas Besar                     */
/* ================================================================ */
function PencairanTab() {
  const [pencairan, setPencairan] = useState<PencairanEntry[]>([]);
  const [mpOrders, setMpOrders] = useState<any[]>([]);
  const [form, setForm] = useState({ tokoKey: '', jumlah: '', tanggal: todayLocal(), keterangan: '' });

  const reload = () => { setPencairan(loadPencairan()); };
  useEffect(() => {
    reload();
    fetchMpSummary().then(setMpOrders).catch(() => {});
    window.addEventListener('pencairan-updated', reload);
    window.addEventListener('storage', reload);
    return () => {
      window.removeEventListener('pencairan-updated', reload);
      window.removeEventListener('storage', reload);
    };
  }, []);

  // Saldo per toko: uang yang bisa dicairkan = Pendapatan Kotor − Fee (= HPP + Keuntungan)
  const tokoMap = new Map<string, { key: string; marketplace: string; tokoNama: string; net: number; cair: number }>();
  for (const o of mpOrders) {
    const key = normalizeTokoKey(`${o.marketplace || 'Marketplace'}||${o.tokoNama || 'Tanpa Toko'}`);
    const t = tokoMap.get(key) || { key, marketplace: o.marketplace || 'Marketplace', tokoNama: o.tokoNama || 'Tanpa Toko', net: 0, cair: 0 };
    t.net += (o.pendapatanKotor || 0) - (o.totalBiaya || 0);
    tokoMap.set(key, t);
  }
  for (const p of pencairan) {
    const key = normalizeTokoKey(p.tokoId || `${p.marketplace || 'Marketplace'}||${p.tokoNama || 'Tanpa Toko'}`);
    const t = tokoMap.get(key);
    if (t) t.cair += p.jumlah;
    else tokoMap.set(key, { key, marketplace: p.marketplace, tokoNama: p.tokoNama, net: 0, cair: p.jumlah });
  }
  const tokos = Array.from(tokoMap.values()).sort((a, b) => (b.net - b.cair) - (a.net - a.cair));
  const totalNet = tokos.reduce((s, t) => s + t.net, 0);
  const totalCair = tokos.reduce((s, t) => s + t.cair, 0);
  const totalSisa = totalNet - totalCair;

  const selected = tokos.find(t => t.key === form.tokoKey);
  const sisaSelected = selected ? selected.net - selected.cair : 0;

  const submit = () => {
    const jml = +form.jumlah || 0;
    if (!form.tokoKey || !selected) { alert('⚠️ Pilih toko dulu.'); return; }
    if (jml <= 0) { alert('⚠️ Jumlah harus lebih dari 0.'); return; }
    if (!bisaCairkan(jml, sisaSelected, totalSisa)) {
      alert(`⚠️ Masukkan rupiah bulat positif yang tidak melebihi saldo toko maupun saldo total. Sisa toko: Rp ${sisaSelected.toLocaleString('id-ID')}; sisa total: Rp ${totalSisa.toLocaleString('id-ID')}. Rekonsiliasi saldo minus sebelum melanjutkan.`);
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.tanggal)) { alert('Isi tanggal dana masuk rekening.'); return; }
    const entry: PencairanEntry = {
      jurnalOtomatis: true,
      id: `pc-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      tanggal: form.tanggal,
      marketplace: selected.marketplace,
      tokoId: selected.key,
      tokoNama: selected.tokoNama,
      jumlah: jml,
      keterangan: form.keterangan.trim() || 'Pencairan saldo marketplace',
    };
    const next = [entry, ...pencairan];
    setPencairan(next);
    savePencairan(next);
    setForm(p => ({ ...p, jumlah: '', keterangan: '' }));
    try { window.dispatchEvent(new Event('refresh-laporan')); } catch {}
    recordActivity([{ modul: 'keuangan', aksi: 'pencairan', refLabel: selected.tokoNama, detail: { jumlah: jml, marketplace: selected.marketplace, tanggal: form.tanggal } }]);
    alert(`✅ Pencairan Rp ${jml.toLocaleString('id-ID')} dari ${selected.tokoNama} tercatat → masuk Kas Besar.`);
  };

  const hapus = (id: string) => {
    if (!confirm('Hapus catatan pencairan ini? Jurnal otomatis terkait juga akan hilang.')) return;
    const next = pencairan.filter(p => p.id !== id);
    setPencairan(next);
    savePencairan(next);
    try { window.dispatchEvent(new Event('refresh-laporan')); } catch {}
  };

  const fmt = (n: number) => `Rp ${n.toLocaleString('id-ID')}`;

  return (
    <div>
      <div className="mb-1 h-1 w-16 rounded-full bg-gradient-to-r from-sky-500 to-sky-300" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-800 sm:text-xl">💸 Pencairan Saldo Marketplace</h2>
          <p className="mt-1 text-sm text-slate-500">Saldo MP = Pendapatan Kotor − Fee. Pencairan baru masuk Kas Besar dan otomatis tercatat sebagai debit Kas di Bank dan kredit Piutang Usaha.</p>
          <p className="mt-1 text-xs text-amber-700">Upload penjualan belum menjurnal piutang otomatis. Rekonsiliasi piutang di Jurnal Umum agar saldo piutang tidak terlihat minus.</p>
        </div>
        <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-700">{tokos.length} toko terdeteksi</span>
      </div>

      {/* KPI */}
      <div className="mt-4 grid grid-cols-3 gap-3">
        <div className="rounded-xl bg-sky-50 border border-sky-200 p-3 text-center">
          <p className="text-lg font-bold text-sky-700">{fmt(totalNet)}</p>
          <p className="text-[10px] text-sky-500 uppercase">Saldo MP (Kotor − Fee)</p>
        </div>
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-center">
          <p className="text-lg font-bold text-emerald-700">{fmt(totalCair)}</p>
          <p className="text-[10px] text-emerald-500 uppercase">Sudah Dicairkan</p>
        </div>
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-center">
          <p className="text-lg font-bold text-amber-700">{fmt(totalSisa)}</p>
          <p className="text-[10px] text-amber-500 uppercase">Belum Dicairkan</p>
        </div>
      </div>

      {/* Daftar toko */}
      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-100">
        <table className="w-full text-left text-xs">
          <thead><tr className="bg-sky-50 text-xs uppercase text-sky-600">
            {['Toko', 'Marketplace', 'Saldo MP (Kotor−Fee)', 'Sudah Cair', 'Sisa', 'Aksi'].map(c => <th key={c} className="px-2 py-2.5 font-semibold whitespace-nowrap">{c}</th>)}
          </tr></thead>
          <tbody className="divide-y divide-slate-50 bg-white">
            {tokos.map(t => (
              <tr key={t.key} className={form.tokoKey === t.key ? 'bg-sky-50/60' : 'hover:bg-slate-50/50'}>
                <td className="px-2 py-2 font-semibold text-slate-700">{t.tokoNama}</td>
                <td className="px-2 py-2"><span className="rounded-full bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">{t.marketplace}</span></td>
                <td className="px-2 py-2 text-slate-600">{fmt(t.net)}</td>
                <td className="px-2 py-2 text-emerald-600 font-semibold">{fmt(t.cair)}</td>
                <td className="px-2 py-2 font-bold text-sky-700">{fmt(t.net - t.cair)}</td>
                <td className="px-2 py-2">
                  <button onClick={() => setForm(p => ({ ...p, tokoKey: t.key }))}
                    className="rounded-lg bg-sky-500 px-2 py-1 text-[10px] font-bold text-white hover:bg-sky-600 whitespace-nowrap">
                    💸 Cairkan
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {tokos.length === 0 && <p className="px-3 py-6 text-center text-xs text-slate-400">Belum ada data keuangan marketplace. Upload di Data Entry → Input Keuangan dulu.</p>}
      </div>

      {/* Form pencairan */}
      {form.tokoKey && (
        <div className="mt-4 rounded-2xl border-2 border-sky-200 bg-sky-50/40 p-4">
          <p className="text-xs font-semibold text-sky-700 mb-2">💸 Catat Pencairan — {selected?.tokoNama} (sisa Rp {sisaSelected.toLocaleString('id-ID')})</p>
          <div className="flex flex-wrap gap-2 items-end">
            <div>
              <label className="block text-[10px] text-slate-500 mb-0.5">Jumlah</label>
              <input type="number" value={form.jumlah} onChange={e => setForm(p => ({ ...p, jumlah: e.target.value }))}
                className="w-40 rounded-lg border px-2 py-1 text-xs font-bold" placeholder="0" />
            </div>
            <div>
              <label className="block text-[10px] text-slate-500 mb-0.5">Tanggal</label>
              <input type="date" value={form.tanggal} onChange={e => setForm(p => ({ ...p, tanggal: e.target.value }))}
                className="rounded-lg border px-2 py-1 text-xs" />
            </div>
            <div className="flex-1 min-w-[160px]">
              <label className="block text-[10px] text-slate-500 mb-0.5">Keterangan</label>
              <input type="text" value={form.keterangan} onChange={e => setForm(p => ({ ...p, keterangan: e.target.value }))}
                className="w-full rounded-lg border px-2 py-1 text-xs" placeholder="contoh: penarikan harian ke BCA…" />
            </div>
            <button onClick={submit} className="rounded-lg bg-sky-500 px-4 py-1.5 text-xs font-bold text-white hover:bg-sky-600">✅ Simpan Pencairan</button>
            <button onClick={() => setForm(p => ({ ...p, tokoKey: '' }))} className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs text-slate-500 hover:bg-slate-200">✕</button>
          </div>
        </div>
      )}

      {/* Riwayat pencairan */}
      <div className="mt-4 rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="bg-slate-50 px-3 py-2">
          <p className="text-xs font-bold text-slate-600">🗄️ Riwayat Pencairan ({pencairan.length})</p>
        </div>
        {pencairan.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-slate-400">Belum ada pencairan tercatat.</p>
        ) : (
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-50">
            {pencairan.map(p => (
              <div key={p.id} className="px-3 py-2 flex flex-wrap items-center gap-2">
                <span className="text-[10px] text-slate-400 whitespace-nowrap">{p.tanggal}</span>
                <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-700">{p.marketplace}</span>
                <span className="text-[11px] font-semibold text-slate-700">{p.tokoNama}</span>
                <span className="text-[11px] font-bold text-emerald-600">+ {fmt(p.jumlah)}</span>
                {p.keterangan && <span className="text-[10px] text-slate-400">— {p.keterangan}</span>}
                <button onClick={() => hapus(p.id)} className="ml-auto text-[10px] text-red-400 hover:text-red-600">🗑 Hapus</button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Alur */}
      <div className="mt-4 rounded-xl bg-indigo-50 border border-indigo-200 p-3 text-xs text-indigo-700">
        🔄 <strong>Alur:</strong> Saldo MP = <strong>Pendapatan Kotor − Fee Marketplace</strong> (= <strong>HPP + Keuntungan</strong>) — ini uang yang benar-benar cair ke rekening marketplace. Pencairan → uang pindah ke <strong>Kas Besar</strong> (bukan pendapatan baru). Total Saldo = <strong>Kas Besar + Kas Kecil + Saldo MP belum cair</strong>.<br />
        📈 <strong>Laba Rugi</strong> tetap pakai Pendapatan Bersih (Kotor − Fee − HPP) dikurangi OPEX & biaya operasional.
      </div>
    </div>
  );
}

/* ================================================================ */
/* TAB 1: Pembayaran PO                                             */
/* ================================================================ */
function PembayaranTab() {
  const [hppData, setHppData] = useLocalStorage<HppPurchase[]>(HPP_STORAGE, []);
  const [payments, setPayments] = useLocalStorage<PaymentRecord[]>(PAYMENT_STORAGE, []);
  const { addJurnal } = useAkuntansi();

  // Live sync: PO yang dikoreksi di Pembelian (tab/page lain) langsung terlihat di sini
  useEffect(() => {
    const reload = () => {
      void (async () => {
        try {
          const raw = await storageGetRaw(HPP_STORAGE);
          if (raw) setHppData(JSON.parse(raw));
        } catch {}
      })();
    };
    window.addEventListener('storage', reload);
    window.addEventListener('shared-data-updated', reload);
    window.addEventListener('pembelian-updated', reload);
    return () => {
      window.removeEventListener('storage', reload);
      window.removeEventListener('shared-data-updated', reload);
      window.removeEventListener('pembelian-updated', reload);
    };
  }, [setHppData]);

  const [filterStatus, setFilterStatus] = useState<'semua' | 'belum' | 'jatuhTempo'>('belum');
  const [filterSupplier, setFilterSupplier] = useState('');
  const [search, setSearch] = useState('');
  const [notaLightbox, setNotaLightbox] = useState<{ noPO: string; fotoBase64: string } | null>(null);

  // Tombstone hapus data — live
  const [tombs, setTombs] = useState<Tombstone[]>([]);
  useEffect(() => {
    const load = () => setTombs(readTombstones());
    load();
    window.addEventListener('tombstones-updated', load);
    window.addEventListener('storage', load);
    return () => {
      window.removeEventListener('tombstones-updated', load);
      window.removeEventListener('storage', load);
    };
  }, []);

  const paymentsAktif = useMemo(() => {
    const payIds = new Set(tombs.filter(t => t.kind === 'payment').map(t => t.id));
    const poIds = new Set(tombs.filter(t => t.kind === 'po').map(t => t.id));
    return payments.filter(p => !payIds.has(p.id) && !poIds.has(p.noPO));
  }, [payments, tombs]);

  const recordedByPo = useMemo(() => {
    const totals = new Map<string, number>();
    for (const payment of paymentsAktif) {
      totals.set(payment.noPO, (totals.get(payment.noPO) ?? 0) + payment.jumlahDibayar);
    }
    return totals;
  }, [paymentsAktif]);

  // Group by noPO
  interface PoGroup { noPO: string; supplierId: string; supplierNama: string; items: HppPurchase[]; total: number; dibayar: number; sisa: number; lunas: boolean; jatuhTempo: string; metodeBayar: MetodeBayar; petugasLogistik: string; dibayarKePetugas: boolean; dikoreksi: boolean; koreksiPada: string; hasFoto: boolean; fotoBase64?: string; }
  const poGroups = useMemo(() => {
    const poIds = new Set(tombs.filter(t => t.kind === 'po').map(t => t.id));
    const map = new Map<string, PoGroup>();
    for (const p of hppData) {
      if (poIds.has(p.noPO)) continue;
      const g = map.get(p.noPO) || { noPO: p.noPO, supplierId: p.supplierId, supplierNama: p.supplierNama, items: [], total: 0, dibayar: 0, sisa: 0, lunas: true, jatuhTempo: p.jatuhTempo || '', metodeBayar: p.metodeBayar, petugasLogistik: p.petugasLogistik || '', dibayarKePetugas: !!p.dibayarKePetugas, dikoreksi: false, koreksiPada: '', hasFoto: false, fotoBase64: undefined };
      g.items.push(p);
      g.total += p.total;
      g.dibayar += p.dibayar;
      if (p.dikoreksi) { g.dikoreksi = true; if (!g.koreksiPada && p.koreksiPada) g.koreksiPada = p.koreksiPada; }
      if (p.fotoBase64 && !g.hasFoto) { g.hasFoto = true; g.fotoBase64 = p.fotoBase64; }
      if (p.jatuhTempo && (!g.jatuhTempo || p.jatuhTempo < g.jatuhTempo)) g.jatuhTempo = p.jatuhTempo;
      if (p.petugasLogistik) g.petugasLogistik = p.petugasLogistik;
      if (!p.dibayarKePetugas) g.dibayarKePetugas = false;
      map.set(p.noPO, g);
    }
    for (const g of map.values()) {
      const recorded = recordedByPo.get(g.noPO) ?? 0;
      g.sisa = paymentRemaining(g.total, g.dibayar, recorded);
      g.dibayar = Math.max(g.dibayar, recorded);
      g.lunas = g.sisa === 0;
    }
    return Array.from(map.values()).sort((a,b) => b.noPO.localeCompare(a.noPO));
  }, [hppData, tombs, recordedByPo]);

  const today = new Date().toISOString().slice(0,10);
  // Normalisasi hanya untuk pencarian; nomor PO asli tetap dipakai untuk pembayaran.
  const normalizeSearch = (value: string) => value.normalize('NFKC')
    .toLowerCase()
    .replace(/[\u00ad\u200b-\u200f\u2060\ufeff]/g, '')
    .replace(/\s*[\u2010-\u2015\u2212-]\s*/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  const query = normalizeSearch(search);
  const filtered = poGroups.filter(g => {
    if (filterStatus==='belum' && g.lunas) return false;
    if (filterStatus==='jatuhTempo' && (g.lunas || !g.jatuhTempo || g.jatuhTempo>today)) return false;
    if (filterSupplier && g.supplierId!==filterSupplier) return false;
    if (query && !normalizeSearch(g.noPO).includes(query) && !normalizeSearch(g.supplierNama).includes(query)) return false;
    return true;
  });

  const suppliers = useMemo(() => {
    const ids = new Set(poGroups.map(g=>g.supplierId));
    return poGroups.filter(g=>ids.has(g.supplierId)).map(g=>[g.supplierId,g.supplierNama] as [string,string]).filter(([id],i,a)=>a.findIndex(x=>x[0]===id)===i);
  },[poGroups]);

  const totalTagihan = filtered.reduce((s,g)=>s+g.sisa,0);
  const totalPO = filtered.length;

  // Modal bayar — per PO, bukan per SKU
  const [bayarPoGroup, setBayarPoGroup] = useState<PoGroup|null>(null);
  const [formBayar, setFormBayar] = useState({ jumlah: '', metode: 'transfer', nomorRef: '', catatan: '', tanggalBayar: todayLocal(), dibayarOleh: '' });
  const [ferr, setFerr] = useState('');
  const [buktiImage, setBuktiImage] = useState<string>('');
  const [ocrResult, setOcrResult] = useState<OcrResult | null>(null);

  // Bukti bayar storage
  const [buktiBayarList, setBuktiBayarList] = useLocalStorage<BuktiBayar[]>(BUKTI_STORAGE, []);

  // OPEX & Biaya — tagihan dari Purchasing
  const [opexList] = useLocalStorage<OpexPurchase[]>(OPEX_STORAGE, []);
  const [biayaList] = useLocalStorage<BiayaOp[]>(BIAYA_STORAGE, []);

  // Total OPEX & Biaya yang sudah dibayar (dari payment history)
  const totalOpexDibayar = paymentsAktif.filter(p => p.noPO.startsWith('OPEX-')).reduce((s, p) => s + p.jumlahDibayar, 0);
  const totalBiayaDibayar = paymentsAktif.filter(p => p.noPO.startsWith('BIAYA-')).reduce((s, p) => s + p.jumlahDibayar, 0);
  const totalOpexSemua = opexList.reduce((s, o) => s + o.total, 0);
  const totalBiayaSemua = biayaList.reduce((s, b) => s + b.jumlah, 0);
  const sisaOpex = totalOpexSemua - totalOpexDibayar;
  const sisaBiaya = totalBiayaSemua - totalBiayaDibayar;

  // Modal bayar OPEX
  const [bayarOpex, setBayarOpex] = useState(false);
  const [bayarBiaya, setBayarBiaya] = useState(false);
  const [formOpexBiaya, setFormOpexBiaya] = useState({ jumlah: '', metode: 'transfer', nomorRef: '', catatan: '', tanggalBayar: today, dibayarOleh: '' });

  const submitted = useRef(false);

  const handleBayarOpexBiaya = (jenis: 'OPEX' | 'BIAYA') => {
    if (submitted.current) return;
    const jml = Number(formOpexBiaya.jumlah);
    const max = jenis === 'OPEX' ? sisaOpex : sisaBiaya;
    const error = paymentAmountError(jml, max);
    if (error) { setFerr(error); return; }
    submitted.current = true;

    const record: PaymentRecord = {
      id: `pay-${Date.now()}`,
      poId: `${jenis}-${Date.now()}`,
      noPO: `${jenis}-TOTAL`,
      supplierNama: jenis === 'OPEX' ? 'Pembelian OPEX (Packing, ATK, dll)' : 'Biaya Operasional (Listrik, Internet, dll)',
      jumlahDibayar: jml,
      sisaSebelum: max,
      sisaSesudah: max - jml,
      metode: formOpexBiaya.metode,
      nomorRef: formOpexBiaya.nomorRef.trim() || '-',
      catatan: formOpexBiaya.catatan.trim(),
      tanggalBayar: formOpexBiaya.tanggalBayar || today,
      dibayarOleh: formOpexBiaya.dibayarOleh.trim() || '-',
    };
    setPayments(prev => [record, ...prev]);
    setBayarOpex(false);
    setBayarBiaya(false);
    recordActivity([{ modul: 'keuangan', aksi: 'bayar-biaya', refLabel: jenis, detail: { jumlah: jml, metode: formOpexBiaya.metode } }]);
    setFormOpexBiaya({ jumlah: '', metode: 'transfer', nomorRef: '', catatan: '', tanggalBayar: today, dibayarOleh: '' });
  };

  const openBayar = (g: PoGroup) => {
    submitted.current = false;
    setBayarPoGroup(g);
    setFormBayar({ jumlah: String(g.sisa), metode:'transfer', nomorRef:'', catatan:'', tanggalBayar:today, dibayarOleh:'' });
    setFerr('');
    setBuktiImage('');
    setOcrResult(null);
  };

  const handleOcrResult = (result: OcrResult) => {
    setOcrResult(result);
    // Auto-fill form dari hasil OCR
    setFormBayar(prev => ({
      ...prev,
      nomorRef: result.nomorRef || prev.nomorRef,
      jumlah: result.jumlah ? String(result.jumlah) : prev.jumlah,
      tanggalBayar: result.tanggal || prev.tanggalBayar,
    }));
  };

  const handleBayar = () => {
    if (!bayarPoGroup || submitted.current) return;
    const current = poGroups.find(g => g.noPO === bayarPoGroup.noPO);
    const recorded = paymentsAktif.filter(p => p.noPO === bayarPoGroup.noPO)
      .reduce((sum, p) => sum + p.jumlahDibayar, 0);
    const remaining = current ? paymentRemaining(current.total, current.dibayar, recorded) : 0;
    const jml = Number(formBayar.jumlah);
    const error = paymentAmountError(jml, remaining);
    if (error) { setFerr(error); return; }
    submitted.current = true;

    const isCash = bayarPoGroup.metodeBayar === 'cash';
    // Distribusi pembayaran ke baris SKU secara EXACT (largest remainder atas sisa
    // tiap item) — membayar sisa tepat membuat SEMUA item lunas, tanpa sisa recehan.
    setHppData(prev => {
      const poItems = prev.filter(p => p.noPO === bayarPoGroup.noPO);
      const sisaMap = new Map<string, number>();
      let totalSisa = 0;
      for (const p of poItems) {
        const s = Math.max(0, p.total - p.dibayar);
        sisaMap.set(p.id, s);
        totalSisa += s;
      }
      const jmlEfektif = Math.min(jml, totalSisa);
      const ratio = totalSisa > 0 ? jmlEfektif / totalSisa : 0;
      const alokasi = new Map<string, number>();
      let sumFloor = 0;
      for (const p of poItems) {
        const f = Math.floor((sisaMap.get(p.id) || 0) * ratio);
        alokasi.set(p.id, f);
        sumFloor += f;
      }
      let sisaDistribusi = jmlEfektif - sumFloor;
      const urut = [...poItems].sort((a, b) => {
        const ra = (sisaMap.get(a.id) || 0) * ratio - Math.floor((sisaMap.get(a.id) || 0) * ratio);
        const rb = (sisaMap.get(b.id) || 0) * ratio - Math.floor((sisaMap.get(b.id) || 0) * ratio);
        return rb - ra;
      });
      for (const p of urut) {
        if (sisaDistribusi <= 0) break;
        alokasi.set(p.id, (alokasi.get(p.id) || 0) + 1);
        sisaDistribusi--;
      }
      const now = Date.now();
      return prev.map(p => {
        if (p.noPO !== bayarPoGroup.noPO) return p;
        const alok = Math.min(alokasi.get(p.id) || 0, Math.max(0, p.total - p.dibayar));
        const newDibayar = p.dibayar + alok;
        const newSisa = p.total - newDibayar;
        return { ...p, dibayar: newDibayar, sisaTagihan: newSisa > 0 ? newSisa : 0, lunas: newDibayar >= p.total, updatedAt: now, ...(isCash ? { dibayarKePetugas: true } : {}) };
      });
    });

    const supplierLabel = isCash && bayarPoGroup.petugasLogistik
      ? `${bayarPoGroup.supplierNama} (via ${bayarPoGroup.petugasLogistik})`
      : bayarPoGroup.supplierNama;
    const keterangan = isCash && bayarPoGroup.petugasLogistik
      ? `Reimburse ${bayarPoGroup.petugasLogistik} — PO ${bayarPoGroup.noPO} - ${bayarPoGroup.supplierNama}`
      : `Pembayaran PO ${bayarPoGroup.noPO} - ${bayarPoGroup.supplierNama}`;

    const record: PaymentRecord = {
      id:`pay-${Date.now()}`, poId:bayarPoGroup.noPO, noPO:bayarPoGroup.noPO, supplierNama: supplierLabel,
      jumlahDibayar:jml, sisaSebelum:remaining, sisaSesudah:remaining-jml,
      metode:formBayar.metode, nomorRef:formBayar.nomorRef.trim()||'-', catatan:formBayar.catatan.trim(),
      tanggalBayar:formBayar.tanggalBayar||today, dibayarOleh:formBayar.dibayarOleh.trim()||'-',
    };
    setPayments(prev=>[record,...prev]);

    // Simpan bukti bayar jika ada gambar
    if (buktiImage) {
      const bukti: BuktiBayar = {
        id: `bukti-${Date.now()}`,
        paymentId: record.id,
        noPO: bayarPoGroup.noPO,
        supplierNama: bayarPoGroup.supplierNama,
        jumlah: jml,
        nomorRef: formBayar.nomorRef.trim() || '-',
        tanggalBayar: formBayar.tanggalBayar || today,
        imageBase64: buktiImage,
        ocrRawText: ocrResult?.rawText || '',
        createdAt: new Date().toISOString(),
      };
      setBuktiBayarList(prev => [bukti, ...prev]);
      try { window.dispatchEvent(new Event('bukti-bayar-updated')); } catch {}
    }

    addJurnal({ tanggal:formBayar.tanggalBayar||today, akunDebitId:'2-1000', akunKreditId:'1-1000', nominal:jml, keterangan, referensi:bayarPoGroup.noPO });
    recordActivity([{ modul: 'keuangan', aksi: 'bayar-po', refLabel: bayarPoGroup.noPO, detail: { jumlah: jml, metode: formBayar.metode, supplier: bayarPoGroup.supplierNama } }]);

    setBayarPoGroup(null);
    setBuktiImage('');
    setOcrResult(null);
  };

  const fmtRp = (n: number) => n >= 1000000 ? `Rp ${(n/1000000).toFixed(1)}jt` : n >= 1000 ? `Rp ${(n/1000).toFixed(0)}rb` : `Rp ${n}`;

  return (
    <div>
      <div className="mb-1 h-1 w-16 rounded-full bg-gradient-to-r from-indigo-500 to-indigo-300" />
      <h2 className="text-lg font-bold text-slate-800 sm:text-xl">Pembayaran PO</h2>
      <p className="mt-1 text-sm text-slate-500">Daftar tagihan PO dari Purchasing. PO Cash/Tunai → bayar ke petugas Logistik yang menjemput & menalangi.</p>

      {/* KPI */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl bg-indigo-50 p-3 text-center"><p className="text-2xl font-bold text-indigo-700">{totalPO}</p><p className="text-xs text-indigo-500">Total Tagihan</p></div>
        <div className="rounded-xl bg-red-50 p-3 text-center"><p className="text-2xl font-bold text-red-600">{fmtRp(totalTagihan)}</p><p className="text-xs text-red-500">Total Outstanding</p></div>
        <div className="rounded-xl bg-amber-50 p-3 text-center"><p className="text-2xl font-bold text-amber-600">{filtered.filter(p => !p.lunas && p.jatuhTempo && p.jatuhTempo <= today).length}</p><p className="text-xs text-amber-500">Jatuh Tempo</p></div>
        <div className="rounded-xl bg-emerald-50 p-3 text-center"><p className="text-2xl font-bold text-emerald-600">{paymentsAktif.length}</p><p className="text-xs text-emerald-500">Total Pembayaran</p></div>
      </div>

      {/* Filter */}
      <div className="mt-4 flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-3">
        <div>
          <label className="block text-xs text-slate-500 mb-1">Status</label>
          <select value={filterStatus} onChange={e => setFilterStatus(e.target.value as typeof filterStatus)} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none">
            <option value="semua">Semua Status</option>
            <option value="belum">⚠️ Belum Lunas</option>
            <option value="jatuhTempo">🔴 Jatuh Tempo</option>
          </select>
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Supplier</label>
          <select value={filterSupplier} onChange={e => setFilterSupplier(e.target.value)} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none">
            <option value="">Semua Supplier</option>
            {suppliers.map(([id, nama]) => <option key={id} value={id}>{nama}</option>)}
          </select>
        </div>
        <div className="flex-1 min-w-[160px]">
          <label className="block text-xs text-slate-500 mb-1">Cari PO / Supplier</label>
          <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="Ketik No PO…" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none" />
        </div>
      </div>

      {/* Tabel Tagihan — grouped by PO */}
      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-100">
        <table className="w-full text-left text-sm">
          <thead><tr className="bg-indigo-50 text-xs uppercase text-indigo-600">
            <th className="px-3 py-3 font-semibold">No PO</th>
            <th className="px-3 py-3 font-semibold">Supplier</th>
            <th className="px-3 py-3 text-right font-semibold">Total</th>
            <th className="px-3 py-3 text-right font-semibold">Dibayar</th>
            <th className="px-3 py-3 text-right font-semibold">Sisa</th>
            <th className="px-3 py-3 font-semibold hidden sm:table-cell">Jatuh Tempo</th>
            <th className="px-3 py-3 text-center font-semibold">Aksi</th>
          </tr></thead>
          <tbody className="divide-y divide-slate-50 bg-white">
            {filtered.length===0 ? <tr><td colSpan={7} className="px-3 py-8 text-center text-sm text-slate-400">Tidak ada tagihan.</td></tr> :
              filtered.map(g => {
                const urgent = !g.lunas && g.jatuhTempo && g.jatuhTempo<=today;
                return (
                  <React.Fragment key={g.noPO}>
                    <tr className={`hover:bg-slate-50 transition ${urgent?'bg-red-50/50':''}`}>
                      <td className="px-3 py-2.5 font-mono text-xs font-bold text-indigo-700">
                        <details><summary className="cursor-pointer">{g.noPO} ({g.items.length} SKU)</summary>
                          <div className="mt-1 pl-2 border-l-2 border-indigo-200">
                            {g.items.map(item=>(<div key={item.id} className="text-[10px] py-0.5"><span className="font-mono text-indigo-500">{item.sku}</span> <span className="text-slate-500">{item.namaSku}</span> <span className="text-slate-400">×{item.qty}</span> <span className="text-slate-500">Rp {item.total.toLocaleString('id-ID')}</span></div>))}
                          </div>
                        </details>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-700">
                        {g.supplierNama}
                        {g.dikoreksi && (
                          <div className="mt-0.5">
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-700" title={g.koreksiPada ? `Dikoreksi ${new Date(g.koreksiPada).toLocaleString('id-ID')}` : 'PO pernah dikoreksi'}>
                              ✏️ PO Dikoreksi{g.koreksiPada ? ` • ${new Date(g.koreksiPada).toLocaleDateString('id-ID')}` : ''}
                            </span>
                          </div>
                        )}
                        {g.hasFoto && g.fotoBase64 && (
                          <div className="mt-0.5">
                            <button onClick={() => setNotaLightbox({ noPO: g.noPO, fotoBase64: g.fotoBase64! })}
                              className="rounded bg-sky-100 px-1.5 py-0.5 text-[9px] font-bold text-sky-700 hover:bg-sky-200"
                              title="Foto nota dari Pembelian">
                              📸 Lihat Nota
                            </button>
                          </div>
                        )}
                        {g.metodeBayar==='cash' && g.petugasLogistik && (
                          <div className="mt-0.5 flex items-center gap-1">
                            <span className="text-[10px] text-amber-600">🛵 {g.petugasLogistik}</span>
                            {g.dibayarKePetugas
                              ? <span className="rounded bg-emerald-100 px-1 text-[9px] text-emerald-600">Sudah direimburse</span>
                              : <span className="rounded bg-amber-100 px-1 text-[9px] text-amber-600">⚡ Blm reimburse</span>
                            }
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right text-xs">Rp {g.total.toLocaleString('id-ID')}</td>
                      <td className="px-3 py-2.5 text-right text-xs text-emerald-600">Rp {g.dibayar.toLocaleString('id-ID')}</td>
                      <td className="px-3 py-2.5 text-right text-xs font-bold text-red-600">Rp {g.sisa.toLocaleString('id-ID')}</td>
                      <td className="px-3 py-2.5 text-xs hidden sm:table-cell">{g.jatuhTempo?<span className={urgent?'text-red-500 font-semibold':'text-slate-500'}>{g.jatuhTempo}</span>:<span className="text-slate-300">-</span>}</td>
                      <td className="px-3 py-2.5 text-center">{g.lunas?<span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700">✅ Lunas</span>:<button onClick={()=>openBayar(g)} className="rounded-lg bg-indigo-500 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700">💳 Bayar</button>}</td>
                    </tr>
                  </React.Fragment>
                );
              })}
          </tbody>
        </table>
      </div>

      {/* ── Tagihan OPEX ── */}
      {opexList.length > 0 && (
        <div className="mt-5 rounded-2xl border-2 border-blue-200 bg-blue-50/30 p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-bold text-blue-700">📦 Tagihan OPEX (Packing, ATK, dll)</p>
              <p className="text-xs text-slate-500 mt-0.5">{opexList.length} item · Total: Rp {totalOpexSemua.toLocaleString('id-ID')} · Dibayar: Rp {totalOpexDibayar.toLocaleString('id-ID')}</p>
            </div>
            {sisaOpex > 0 && (
              <button
                onClick={() => { submitted.current = false; setBayarOpex(true); setBayarBiaya(false); setFormOpexBiaya({ jumlah: String(sisaOpex), metode: 'transfer', nomorRef: '', catatan: '', tanggalBayar: today, dibayarOleh: '' }); setFerr(''); }}
                className="rounded-lg bg-blue-500 px-4 py-1.5 text-xs font-bold text-white hover:bg-blue-600"
              >
                💳 Bayar (Sisa Rp {sisaOpex.toLocaleString('id-ID')})
              </button>
            )}
            {sisaOpex <= 0 && <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700">✅ Lunas</span>}
          </div>
        </div>
      )}

      {/* ── Tagihan Biaya Operasional ── */}
      {biayaList.length > 0 && (
        <div className="mt-3 rounded-2xl border-2 border-amber-200 bg-amber-50/30 p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-bold text-amber-700">💸 Tagihan Biaya Operasional</p>
              <p className="text-xs text-slate-500 mt-0.5">{biayaList.length} catatan · Total: Rp {totalBiayaSemua.toLocaleString('id-ID')} · Dibayar: Rp {totalBiayaDibayar.toLocaleString('id-ID')}</p>
            </div>
            {sisaBiaya > 0 && (
              <button
                onClick={() => { submitted.current = false; setBayarBiaya(true); setBayarOpex(false); setFormOpexBiaya({ jumlah: String(sisaBiaya), metode: 'transfer', nomorRef: '', catatan: '', tanggalBayar: today, dibayarOleh: '' }); setFerr(''); }}
                className="rounded-lg bg-amber-500 px-4 py-1.5 text-xs font-bold text-white hover:bg-amber-600"
              >
                💳 Bayar (Sisa Rp {sisaBiaya.toLocaleString('id-ID')})
              </button>
            )}
            {sisaBiaya <= 0 && <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700">✅ Lunas</span>}
          </div>
        </div>
      )}

      {/* Modal Bayar OPEX / Biaya */}
      {(bayarOpex || bayarBiaya) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => { setBayarOpex(false); setBayarBiaya(false); }}>
          <div className="w-full max-w-sm rounded-2xl bg-white shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="border-b border-slate-200 px-5 py-4">
              <p className="text-sm font-bold text-indigo-700">💳 Bayar {bayarOpex ? 'OPEX' : 'Biaya Operasional'}</p>
              <p className="mt-1 text-xs text-slate-500">{bayarOpex ? 'Packing, ATK, Kebersihan, dll' : 'Listrik, Internet, Transport, dll'}</p>
              <div className="mt-2 text-xs">
                <span className="text-slate-400">Sisa Tagihan: </span>
                <span className="font-bold text-red-600">Rp {(bayarOpex ? sisaOpex : sisaBiaya).toLocaleString('id-ID')}</span>
              </div>
            </div>
            <div className="p-5 space-y-3">
              <div><label className="block text-xs font-semibold text-slate-600 mb-1">Jumlah Dibayar *</label><input type="number" value={formOpexBiaya.jumlah} onChange={e => setFormOpexBiaya(p => ({ ...p, jumlah: e.target.value }))} className="w-full rounded-xl border bg-slate-50 px-3 py-2 text-center text-sm font-bold focus:border-indigo-500 focus:outline-none" /></div>
              <div><label className="block text-xs font-semibold text-slate-600 mb-1">Metode Bayar</label><select value={formOpexBiaya.metode} onChange={e => setFormOpexBiaya(p => ({ ...p, metode: e.target.value }))} className="w-full rounded-xl border bg-slate-50 px-3 py-2 text-sm">
                <option value="transfer">🏦 Transfer</option><option value="cash">💵 Cash</option><option value="cek">📝 Cek/Giro</option>
              </select></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block text-xs font-semibold text-slate-600 mb-1">No. Referensi</label><input type="text" value={formOpexBiaya.nomorRef} onChange={e => setFormOpexBiaya(p => ({ ...p, nomorRef: e.target.value }))} className="w-full rounded-xl border bg-slate-50 px-3 py-2 text-sm" /></div>
                <div><label className="block text-xs font-semibold text-slate-600 mb-1">Tgl Bayar</label><input type="date" value={formOpexBiaya.tanggalBayar} onChange={e => setFormOpexBiaya(p => ({ ...p, tanggalBayar: e.target.value }))} className="w-full rounded-xl border bg-slate-50 px-3 py-2 text-sm" /></div>
              </div>
              <div><label className="block text-xs font-semibold text-slate-600 mb-1">Dibayar Oleh</label><input type="text" value={formOpexBiaya.dibayarOleh} onChange={e => setFormOpexBiaya(p => ({ ...p, dibayarOleh: e.target.value }))} className="w-full rounded-xl border bg-slate-50 px-3 py-2 text-sm" /></div>
              {ferr && <p className="text-sm text-red-500">{ferr}</p>}
            </div>
            <div className="flex gap-2 border-t border-slate-200 px-5 py-3">
              <button onClick={() => { setBayarOpex(false); setBayarBiaya(false); }} className="flex-1 rounded-xl bg-slate-100 py-2 text-sm font-semibold text-slate-600">Batal</button>
              <button onClick={() => handleBayarOpexBiaya(bayarOpex ? 'OPEX' : 'BIAYA')} className="flex-1 rounded-xl bg-indigo-500 py-2 text-sm font-bold text-white">✅ Konfirmasi Bayar</button>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox Nota dari Pembelian */}
      {notaLightbox && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setNotaLightbox(null)}>
          <div className="max-w-xl w-full rounded-2xl bg-white shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
              <p className="font-mono text-sm font-bold text-emerald-700">📸 Nota {notaLightbox.noPO} <span className="text-[10px] font-normal text-slate-400">(dari Pembelian)</span></p>
              <button onClick={() => setNotaLightbox(null)} className="rounded-full bg-slate-100 p-1.5 text-slate-500 hover:bg-slate-200">✕</button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={notaLightbox.fotoBase64} alt={"Nota " + notaLightbox.noPO} className="max-h-[75vh] w-full object-contain bg-slate-50" />
          </div>
        </div>
      )}

      {/* Modal Bayar — per PO */}
      {bayarPoGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={()=>setBayarPoGroup(null)}>
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl max-h-[90vh] overflow-y-auto" onClick={e=>e.stopPropagation()}>
            <div className="border-b border-slate-200 px-5 py-4">
              <p className="text-sm font-bold text-indigo-700">
                {bayarPoGroup.metodeBayar==='cash' && bayarPoGroup.petugasLogistik ? '💵 Reimburse Petugas' : '💳 Pembayaran PO'}
              </p>
              <p className="mt-1 font-mono text-xs text-slate-500">
                {bayarPoGroup.noPO} — {bayarPoGroup.supplierNama}
              </p>
              {bayarPoGroup.metodeBayar==='cash' && bayarPoGroup.petugasLogistik && (
                <p className="mt-1 text-xs text-amber-700 bg-amber-50 rounded-lg px-2 py-1">
                  🛵 PO ini dijemput & ditalangi oleh <strong>{bayarPoGroup.petugasLogistik}</strong>. Pembayaran ini untuk reimburse ke petugas tsb.
                </p>
              )}
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                <div><span className="text-slate-400">Total PO:</span><span className="font-semibold">Rp {bayarPoGroup.total.toLocaleString('id-ID')}</span></div>
                <div><span className="text-slate-400">Sudah Dibayar:</span><span className="font-semibold text-emerald-600">Rp {bayarPoGroup.dibayar.toLocaleString('id-ID')}</span></div>
                <div className="col-span-2"><span className="text-slate-400">Sisa Tagihan:</span><span className="font-bold text-red-600">Rp {bayarPoGroup.sisa.toLocaleString('id-ID')}</span></div>
              </div>
              {/* SKU list */}
              <details className="mt-2"><summary className="cursor-pointer text-xs text-slate-400">{bayarPoGroup.items.length} SKU ▼</summary>
                <div className="mt-1 space-y-0.5 max-h-32 overflow-y-auto">{bayarPoGroup.items.map(item=>(<div key={item.id} className="text-[10px] flex justify-between"><span>{item.sku} {item.namaSku} ×{item.qty}</span><span>Rp {item.total.toLocaleString('id-ID')}</span></div>))}</div>
              </details>
            </div>
            <div className="p-5 space-y-3">
              <div><label className="block text-xs font-semibold text-slate-600 mb-1">Jumlah Dibayar *</label><input type="number" value={formBayar.jumlah} onChange={e=>setFormBayar(p=>({...p,jumlah:e.target.value}))} className="w-full rounded-xl border bg-slate-50 px-3 py-2 text-center text-sm font-bold focus:border-indigo-500 focus:outline-none" /></div>
              <div><label className="block text-xs font-semibold text-slate-600 mb-1">Metode Bayar</label><div className="flex gap-2">{METODE_OPTIONS.map(m=>(<button key={m.value} onClick={()=>setFormBayar(p=>({...p,metode:m.value}))} className={`flex-1 rounded-xl px-3 py-2 text-xs font-semibold transition ${formBayar.metode===m.value?'bg-indigo-500 text-white':'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>{m.icon} {m.label}</button>))}</div></div>
              <div className="grid grid-cols-2 gap-3"><div><label className="block text-xs font-semibold text-slate-600 mb-1">No. Referensi</label><input type="text" value={formBayar.nomorRef} onChange={e=>setFormBayar(p=>({...p,nomorRef:e.target.value}))} placeholder="No. TRX…" className="w-full rounded-xl border bg-slate-50 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none" /></div><div><label className="block text-xs font-semibold text-slate-600 mb-1">Tgl Bayar</label><input type="date" value={formBayar.tanggalBayar} onChange={e=>setFormBayar(p=>({...p,tanggalBayar:e.target.value}))} className="w-full rounded-xl border bg-slate-50 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none" /></div></div>
              <div><label className="block text-xs font-semibold text-slate-600 mb-1">Dibayar Oleh</label><input type="text" value={formBayar.dibayarOleh} onChange={e=>setFormBayar(p=>({...p,dibayarOleh:e.target.value}))} placeholder="Nama staff finance…" className="w-full rounded-xl border bg-slate-50 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none" /></div>
              <div><label className="block text-xs font-semibold text-slate-600 mb-1">Catatan</label><textarea value={formBayar.catatan} onChange={e=>setFormBayar(p=>({...p,catatan:e.target.value}))} placeholder="Opsional…" rows={2} className="w-full rounded-xl border bg-slate-50 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none" /></div>

              {/* Upload Bukti Bayar + OCR */}
              <div className="border-t border-slate-100 pt-3">
                <BuktiBayarUpload
                  onOcrResult={handleOcrResult}
                  onImageReady={(b64) => setBuktiImage(b64)}
                />
              </div>

              {/* Indikator auto-fill dari OCR */}
              {ocrResult && (ocrResult.nomorRef || ocrResult.jumlah || ocrResult.tanggal) && (
                <div className="rounded-lg bg-indigo-50 px-3 py-2 text-xs text-indigo-600 flex items-center gap-1.5">
                  <span>🤖</span> Data No. Referensi, jumlah & tanggal diisi otomatis dari bukti transfer. Silakan periksa kembali.
                </div>
              )}

              {ferr&&<p className="text-sm text-red-500">{ferr}</p>}
            </div>
            <div className="flex gap-2 border-t border-slate-200 px-5 py-3"><button onClick={()=>setBayarPoGroup(null)} className="flex-1 rounded-xl bg-slate-100 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-200">Batal</button><button onClick={handleBayar} className="flex-1 rounded-xl bg-indigo-500 py-2 text-sm font-bold text-white hover:bg-indigo-700">✅ Konfirmasi Bayar</button></div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ================================================================ */
/* ================================================================ */
/* TAB: Penjualan Lain-lain (di luar Kasir & Marketplace)           */
/* ================================================================ */
const PENJUALAN_LAIN_STORAGE = 'mma_penjualan_lain';
interface PenjualanLainEntry {
  id: string; tanggal: string; kategori: string; keterangan: string;
  jumlah: number; kas: 'besar' | 'kecil'; kasEntryId?: string;
}
const KATEGORI_LAIN = ['📦 Kardus Bekas', '🔁 Barang Retur/Afkir', '🛢️ Limbah/Oli', '🛠️ Aset Bekas', '✨ Lainnya'];

function PenjualanLainTab() {
  const [list, setList] = useState<PenjualanLainEntry[]>([]);
  const [mounted, setMounted] = useState(false);
  const [f, setF] = useState({ tanggal: todayLocal(), kategori: KATEGORI_LAIN[0], keterangan: '', jumlah: '', kas: 'kecil' as 'besar' | 'kecil' });
  const [ferr, setFerr] = useState('');

  useEffect(() => {
    try { const r = localStorage.getItem(PENJUALAN_LAIN_STORAGE); if (r) setList(JSON.parse(r)); } catch {}
    setMounted(true);
  }, []);
  useEffect(() => {
    if (mounted) { try { localStorage.setItem(PENJUALAN_LAIN_STORAGE, JSON.stringify(list)); } catch {} }
  }, [list, mounted]);

  const simpan = () => {
    setFerr('');
    const jml = Math.round(+f.jumlah || 0);
    if (jml <= 0) { setFerr('Jumlah harus lebih dari 0.'); return; }
    if (!f.tanggal) { setFerr('Tanggal wajib diisi.'); return; }

    // Catat ke kas tujuan (Kas Kecil / Kas Besar) — otomatis masuk Riwayat Uang Masuk & saldo
    let kasEntryId = '';
    const ketKas = `${f.kategori}${f.keterangan.trim() ? ` - ${f.keterangan.trim()}` : ''}`;
    try {
      if (f.kas === 'kecil') {
        const kk = JSON.parse(localStorage.getItem(KAS_KECIL_STORAGE) || '[]');
        kasEntryId = `kk-lain-${Date.now()}`;
        kk.unshift({ id: kasEntryId, tanggal: f.tanggal, jumlah: jml, jenis: 'masuk', keterangan: ketKas, sumber: 'penjualan-lain' });
        localStorage.setItem(KAS_KECIL_STORAGE, JSON.stringify(kk));
        window.dispatchEvent(new Event('kas-kecil-updated'));
      } else {
        const kb = JSON.parse(localStorage.getItem('mma_kas_besar_masuk') || '[]');
        kasEntryId = `kb-lain-${Date.now()}`;
        kb.unshift({ id: kasEntryId, tanggal: f.tanggal, jumlah: jml, sumber: 'penjualan-lain', keterangan: ketKas });
        localStorage.setItem('mma_kas_besar_masuk', JSON.stringify(kb));
      }
    } catch {}

    const entry: PenjualanLainEntry = {
      id: `pl-${Date.now()}`, tanggal: f.tanggal, kategori: f.kategori,
      keterangan: f.keterangan.trim(), jumlah: jml, kas: f.kas, kasEntryId,
    };
    setList(prev => [entry, ...prev]);

    recordActivity([{ modul: 'keuangan', aksi: 'penjualan-lain', refLabel: entry.kategori, detail: { jumlah: jml, kas: f.kas, keterangan: entry.keterangan, tanggal: f.tanggal } }]);

    setF({ tanggal: todayLocal(), kategori: KATEGORI_LAIN[0], keterangan: '', jumlah: '', kas: 'kecil' });
  };

  const hapus = (entry: PenjualanLainEntry) => {
    if (!window.confirm(`Hapus penjualan lain "${entry.kategori} ${entry.keterangan}" Rp ${entry.jumlah.toLocaleString('id-ID')}?\nEntry kas terkait juga akan dihapus & saldo menyesuaikan.`)) return;
    setList(prev => prev.filter(e => e.id !== entry.id));
    try {
      if (entry.kas === 'kecil') {
        const kk = JSON.parse(localStorage.getItem(KAS_KECIL_STORAGE) || '[]');
        localStorage.setItem(KAS_KECIL_STORAGE, JSON.stringify(kk.filter((e: any) => e.id !== entry.kasEntryId)));
        if (entry.kasEntryId) addTombstones([{ id: entry.kasEntryId, kind: 'kaskecil' }]);
        window.dispatchEvent(new Event('kas-kecil-updated'));
      } else {
        const kb = JSON.parse(localStorage.getItem('mma_kas_besar_masuk') || '[]');
        localStorage.setItem('mma_kas_besar_masuk', JSON.stringify(kb.filter((e: any) => e.id !== entry.kasEntryId)));
        if (entry.kasEntryId) addTombstones([{ id: entry.kasEntryId, kind: 'kasbesar' }]);
      }
    } catch {}
  };

  const totalBulanIni = list
    .filter(e => e.tanggal.startsWith(new Date().toISOString().slice(0, 7)))
    .reduce((s, e) => s + e.jumlah, 0);

  return (
    <div>
      <div className="mb-1 h-1 w-16 rounded-full bg-gradient-to-r from-indigo-500 to-indigo-300" />
      <h2 className="text-lg font-bold text-slate-800 sm:text-xl">💵 Penjualan Lain-lain</h2>
      <p className="mt-1 text-sm text-slate-500">Penjualan di luar Kasir & Online Marketplace — kardus bekas, barang retur/afkir, dsb. Otomatis masuk Laba Rugi, Arus Kas, dan kas pilihan.</p>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl bg-indigo-50 p-3 text-center"><p className="text-2xl font-bold text-indigo-700">{list.length}</p><p className="text-xs text-indigo-500">Total Catatan</p></div>
        <div className="rounded-xl bg-emerald-50 p-3 text-center"><p className="text-2xl font-bold text-emerald-700">Rp {totalBulanIni.toLocaleString('id-ID')}</p><p className="text-xs text-emerald-500">Total Bulan Ini</p></div>
        <div className="rounded-xl bg-amber-50 p-3 text-center"><p className="text-2xl font-bold text-amber-700">Rp {list.reduce((s, e) => s + e.jumlah, 0).toLocaleString('id-ID')}</p><p className="text-xs text-amber-500">Total Semua</p></div>
      </div>

      {/* Form */}
      <div className="mt-4 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1"><span className="text-xs font-semibold text-slate-600">Tanggal</span><input type="date" value={f.tanggal} onChange={e => setF({ ...f, tanggal: e.target.value })} className="rounded-xl border px-2 py-1.5 text-sm" /></label>
          <label className="flex flex-col gap-1"><span className="text-xs font-semibold text-slate-600">Kategori</span>
            <select value={f.kategori} onChange={e => setF({ ...f, kategori: e.target.value })} className="rounded-xl border px-2 py-1.5 text-sm">
              {KATEGORI_LAIN.map(k => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1"><span className="text-xs font-semibold text-slate-600">Keterangan</span><input value={f.keterangan} onChange={e => setF({ ...f, keterangan: e.target.value })} placeholder="cth: 50 kg kardus ke pengepul" className="rounded-xl border px-2 py-1.5 text-sm" /></label>
          <label className="flex flex-col gap-1"><span className="text-xs font-semibold text-slate-600">Jumlah (Rp)</span><input type="number" value={f.jumlah} onChange={e => setF({ ...f, jumlah: e.target.value })} placeholder="0" className="rounded-xl border px-2 py-1.5 text-sm font-bold" /></label>
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <div className="flex gap-1">
            <button onClick={() => setF({ ...f, kas: 'kecil' })} className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${f.kas === 'kecil' ? 'bg-amber-500 text-white' : 'bg-white text-slate-600 border border-slate-200'}`}>🟡 Masuk Kas Kecil</button>
            <button onClick={() => setF({ ...f, kas: 'besar' })} className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${f.kas === 'besar' ? 'bg-emerald-500 text-white' : 'bg-white text-slate-600 border border-slate-200'}`}>🏦 Masuk Kas Besar</button>
          </div>
          <button onClick={simpan} className="rounded-xl bg-indigo-500 px-4 py-1.5 text-sm font-bold text-white hover:bg-indigo-700">💾 Simpan</button>
        </div>
        {ferr && <p className="mt-2 text-xs text-red-600">{ferr}</p>}
      </div>

      {/* Riwayat */}
      <div className="mt-4 rounded-xl border border-slate-100 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead><tr className="bg-slate-50 text-xs uppercase text-slate-500">
            <th className="px-3 py-2.5 font-semibold">Tanggal</th>
            <th className="px-3 py-2.5 font-semibold">Kategori</th>
            <th className="px-3 py-2.5 font-semibold">Keterangan</th>
            <th className="px-3 py-2.5 font-semibold">Kas</th>
            <th className="px-3 py-2.5 font-semibold text-right">Jumlah</th>
            <th className="px-3 py-2.5 font-semibold text-center">Aksi</th>
          </tr></thead>
          <tbody className="divide-y divide-slate-50 bg-white">
            {list.length === 0 ? (
              <tr><td colSpan={6} className="py-8 text-center text-slate-400">Belum ada penjualan lain-lain tercatat.</td></tr>
            ) : (
              list.map(e => (
                <tr key={e.id} className="hover:bg-indigo-50/30">
                  <td className="px-3 py-2 text-slate-500">{e.tanggal}</td>
                  <td className="px-3 py-2 font-medium text-slate-700">{e.kategori}</td>
                  <td className="px-3 py-2 text-slate-600">{e.keterangan || '-'}</td>
                  <td className="px-3 py-2">{e.kas === 'besar' ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">🏦 Besar</span> : <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700">🟡 Kecil</span>}</td>
                  <td className="px-3 py-2 text-right font-bold text-emerald-600">Rp {e.jumlah.toLocaleString('id-ID')}</td>
                  <td className="px-3 py-2 text-center"><button onClick={() => hapus(e)} title="Hapus (kas terkait ikut terhapus)" className="text-red-300 hover:text-red-600 text-xs">🗑</button></td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* TAB 2: Arus Kas                                                   */
/* ================================================================ */
function ArusKasTab() {
  const [hppData] = useLocalStorage<HppPurchase[]>(HPP_STORAGE, []);
  const [payments] = useLocalStorage<PaymentRecord[]>(PAYMENT_STORAGE, []);
  const [biayaData] = useLocalStorage<BiayaOp[]>(BIAYA_STORAGE, []);
  const [opexData] = useLocalStorage<OpexPurchase[]>(OPEX_STORAGE, []);
  const [pencairan] = useLocalStorage<PencairanEntry[]>(PENCAIRAN_STORAGE, []);
  const [penjualan] = useLocalStorage<any[]>('mma_penjualan_transaksi', []);
  const [penjualanLain] = useLocalStorage<any[]>('mma_penjualan_lain', []);

  const [bulan, setBulan] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
  });

  const prefix = bulan; // YYYY-MM

  const totalPembayaran = payments.filter(p => p.tanggalBayar.startsWith(prefix)).reduce((s, p) => s + p.jumlahDibayar, 0);
  const totalBiaya = biayaData.filter(b => b.tanggal.startsWith(prefix)).reduce((s, b) => s + b.jumlah, 0);
  const totalOpex = opexData.filter(o => o.tanggal.startsWith(prefix)).reduce((s, o) => s + o.total, 0);
  const totalKeluar = totalPembayaran + totalBiaya + totalOpex;

  // Pemasukan nyata: penjualan kasir + penjualan lain-lain + pencairan saldo marketplace
  const totalPenjualan = penjualan.filter(t => t.tanggal && t.tanggal.startsWith(prefix)).reduce((s, t) => s + (t.total || 0), 0);
  const totalPenjualanLain = penjualanLain.filter(t => t.tanggal && t.tanggal.startsWith(prefix)).reduce((s, t) => s + (t.jumlah || 0), 0);
  const totalPencairanBulan = pencairan.filter(p => p.tanggal && p.tanggal.startsWith(prefix)).reduce((s, p) => s + (p.jumlah || 0), 0);
  const totalMasuk = totalPenjualan + totalPenjualanLain + totalPencairanBulan;

  const saldoAkhir = totalMasuk - totalKeluar;

  // Harian dalam bulan ini
  const dailyFlow = useMemo(() => {
    const [y, m] = bulan.split('-').map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    const days: { tgl: string; masuk: number; keluar: number }[] = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const tgl = `${bulan}-${String(d).padStart(2,'0')}`;
      const bayarHari = payments.filter(p => p.tanggalBayar === tgl).reduce((s, p) => s + p.jumlahDibayar, 0);
      const biayaHari = biayaData.filter(b => b.tanggal === tgl).reduce((s, b) => s + b.jumlah, 0);
      const opexHari = opexData.filter(o => o.tanggal === tgl).reduce((s, o) => s + o.total, 0);
      const jualHari = penjualan.filter(t => t.tanggal === tgl).reduce((s, t) => s + (t.total || 0), 0);
      const lainHari = penjualanLain.filter(t => t.tanggal === tgl).reduce((s, t) => s + (t.jumlah || 0), 0);
      const cairHari = pencairan.filter(p => p.tanggal === tgl).reduce((s, p) => s + (p.jumlah || 0), 0);
      days.push({
        tgl: String(d),
        masuk: jualHari + lainHari + cairHari,
        keluar: bayarHari + biayaHari + opexHari,
      });
    }
    return days;
  }, [payments, biayaData, opexData, penjualan, penjualanLain, pencairan, bulan]);

  const maxMasuk = Math.max(...dailyFlow.map(d => d.masuk), 1);
  const maxKeluar = Math.max(...dailyFlow.map(d => d.keluar), 1);
  const maxFlow = Math.max(maxMasuk, maxKeluar, 1);

  const fmtRp = (n: number) => n >= 1000000 ? `Rp ${(n/1000000).toFixed(1)}jt` : n >= 1000 ? `Rp ${(n/1000).toFixed(0)}rb` : `Rp ${n}`;

  return (
    <div>
      <div className="mb-1 h-1 w-16 rounded-full bg-gradient-to-r from-indigo-500 to-indigo-300" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-800 sm:text-xl">Arus Kas</h2>
          <p className="mt-1 text-sm text-slate-500">Ringkasan pemasukan & pengeluaran bulanan.</p>
        </div>
        <input type="month" value={bulan} onChange={e => setBulan(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none" />
      </div>

      {/* KPI */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl bg-emerald-50 p-3 text-center"><p className="text-lg font-bold text-emerald-700">{fmtRp(totalMasuk)}</p><p className="text-xs text-emerald-500">Pemasukan</p></div>
        <div className="rounded-xl bg-red-50 p-3 text-center"><p className="text-lg font-bold text-red-600">{fmtRp(totalKeluar)}</p><p className="text-xs text-red-500">Pengeluaran</p></div>
        <div className={`rounded-xl p-3 text-center ${saldoAkhir >= 0 ? 'bg-blue-50' : 'bg-red-100'}`}><p className={`text-lg font-bold ${saldoAkhir >= 0 ? 'text-blue-700' : 'text-red-700'}`}>{fmtRp(saldoAkhir)}</p><p className="text-xs text-slate-500">Saldo Akhir</p></div>
        <div className="rounded-xl bg-indigo-50 p-3 text-center"><p className="text-lg font-bold text-indigo-700">{payments.filter(p => p.tanggalBayar.startsWith(prefix)).length}</p><p className="text-xs text-indigo-500">Pembayaran</p></div>
      </div>

      {/* Detail */}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-3">📥 Pemasukan Bulan Ini</p>
          <div className="space-y-2">
            {[
              { label: 'Penjualan Kasir', amount: totalPenjualan, color: 'bg-emerald-400', icon: '🛒' },
              { label: 'Pencairan Marketplace', amount: totalPencairanBulan, color: 'bg-sky-400', icon: '💸' },
            ].map(item => {
              const max = Math.max(totalPenjualan, totalPencairanBulan, 1);
              return (
                <div key={item.label} className="flex items-center gap-2">
                  <span className="text-sm">{item.icon}</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between text-xs mb-0.5"><span className="text-slate-600">{item.label}</span><span className="font-semibold text-slate-700">{fmtRp(item.amount)}</span></div>
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden"><div className={`h-full rounded-full ${item.color}`} style={{ width: `${(item.amount/max)*100}%` }} /></div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-3">📤 Pengeluaran Bulan Ini</p>
          <div className="space-y-2">
            {[
              { label: 'Pembayaran PO', amount: totalPembayaran, color: 'bg-red-400', icon: '💳' },
              { label: 'Biaya Operasional', amount: totalBiaya, color: 'bg-amber-400', icon: '💸' },
              { label: 'Pembelian OPEX', amount: totalOpex, color: 'bg-blue-400', icon: '📦' },
            ].map(item => {
              const max = Math.max(totalPembayaran, totalBiaya, totalOpex, 1);
              return (
                <div key={item.label} className="flex items-center gap-2">
                  <span className="text-sm">{item.icon}</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between text-xs mb-0.5"><span className="text-slate-600">{item.label}</span><span className="font-semibold text-slate-700">{fmtRp(item.amount)}</span></div>
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden"><div className={`h-full rounded-full ${item.color}`} style={{ width: `${(item.amount/max)*100}%` }} /></div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Tren harian */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-3">📊 Arus Harian <span className="text-emerald-500">▲masuk</span> <span className="text-red-400">▼keluar</span></p>
          <div className="flex items-end gap-[1px] h-24">
            {dailyFlow.map((d, i) => (
              <div key={i} className="flex-1 flex flex-col items-center justify-end min-w-[6px] h-full">
                <div className="w-full bg-emerald-400 rounded-t-sm transition-all" style={{ height: `${Math.max((d.masuk/maxFlow)*100, d.masuk > 0 ? 2 : 0)}%` }} title={`${d.tgl}: masuk ${fmtRp(d.masuk)}`} />
                <div className="w-full bg-red-400 transition-all" style={{ height: `${Math.max((d.keluar/maxFlow)*100, d.keluar > 0 ? 2 : 0)}%` }} title={`${d.tgl}: keluar ${fmtRp(d.keluar)}`} />
                {dailyFlow.length <= 31 && (i % 5 === 0 || i === dailyFlow.length-1) && <span className="text-[8px] text-slate-400 mt-0.5">{d.tgl}</span>}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ================================================================ */
/* TAB 3: Riwayat Pembayaran                                        */
/* ================================================================ */
function RiwayatTab() {
  const [payments, setPayments] = useLocalStorage<PaymentRecord[]>(PAYMENT_STORAGE, []);
  const [hppDataAll, setHppDataAll] = useLocalStorage<HppPurchase[]>(HPP_STORAGE, []);
  const [search, setSearch] = useState('');
  const [filterBulan, setFilterBulan] = useState('');
  const [refundPay, setRefundPay] = useState<PaymentRecord | null>(null);
  const [refundBusy, setRefundBusy] = useState(false);
  const [tombs, setTombs] = useState<Tombstone[]>([]);

  useEffect(() => {
    const load = () => setTombs(readTombstones());
    load();
    window.addEventListener('tombstones-updated', load);
    window.addEventListener('storage', load);
    return () => {
      window.removeEventListener('tombstones-updated', load);
      window.removeEventListener('storage', load);
    };
  }, []);

  const payIds = useMemo(() => new Set(tombs.filter(t => t.kind === 'payment').map(t => t.id)), [tombs]);
  const paymentsAktif = useMemo(() => payments.filter(p => !payIds.has(p.id)), [payments, payIds]);

  const filtered = useMemo(() => {
    return paymentsAktif.filter(p => {
      if (filterBulan && !p.tanggalBayar.startsWith(filterBulan)) return false;
      if (search && !p.noPO.toLowerCase().includes(search.toLowerCase()) && !p.supplierNama.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [paymentsAktif, filterBulan, search]);

  const totalDibayar = filtered.reduce((s, p) => s + p.jumlahDibayar, 0);

  /* ── Refund pembayaran (mis. bayar 2x) ──
   * Tombstone pembayaran → pengeluaran Kas Besar otomatis batal (uang kembali).
   * Item HPP PO dihitung ulang → kalau koreksi PO masih ada selisih, PO kembali
   * berstatus "belum lunas" dan muncul di tab Pembayaran PO. */
  const prosesRefundPembayaran = async () => {
    if (!refundPay) return;
    setRefundBusy(true);
    const jml = refundPay.jumlahDibayar;
    const noPO = refundPay.noPO;
    let sisaSetelah = 0;
    try {
      // 1. Tombstone pembayaran → riwayat & Kas Besar otomatis menyesuaikan
      addTombstones([{ id: refundPay.id, kind: 'payment' }]);
      setPayments(prev => prev.filter(x => x.id !== refundPay.id));

      // 2. Hitung ulang dibayar/lunas item HPP PO ini dari pembayaran yang tersisa
      //    (distribusi exact — jumlah dibayar pas, tanpa selisih pembulatan)
      const raw = await storageGetRaw(HPP_STORAGE);
      if (raw) {
        const hpp: HppPurchase[] = JSON.parse(raw);
        const tombsNow = readTombstones();
        const tombPayIds = new Set(tombsNow.filter(t => t.kind === 'payment').map(t => t.id));
        const remaining = payments.filter(p => p.noPO === noPO && !tombPayIds.has(p.id));
        const totalDibayar = remaining.reduce((s, p) => s + (p.jumlahDibayar || 0), 0);
        const items = hpp.filter(x => x.noPO === noPO);
        const total = items.reduce((s, i) => s + (i.total || 0), 0);
        const dibayar = Math.min(totalDibayar, total);
        const ratio = total > 0 ? dibayar / total : 0;
        const now = Date.now();
        // Alokasi dasar (floor) + sisa dibagikan ke sisa pecahan terbesar
        const alokasi = new Map<number, number>();
        let sumFloor = 0;
        const targetIdx = hpp.map((x, idx) => ({ x, idx })).filter(({ x }) => x.noPO === noPO);
        for (const { x, idx } of targetIdx) {
          const f = Math.floor((x.total || 0) * ratio);
          alokasi.set(idx, f);
          sumFloor += f;
        }
        let sisaDistribusi = dibayar - sumFloor;
        const bySisaPecahan = [...targetIdx].sort((a, b) => {
          const ra = (a.x.total || 0) * ratio - Math.floor((a.x.total || 0) * ratio);
          const rb = (b.x.total || 0) * ratio - Math.floor((b.x.total || 0) * ratio);
          return rb - ra;
        });
        for (const { idx } of bySisaPecahan) {
          if (sisaDistribusi <= 0) break;
          alokasi.set(idx, alokasi.get(idx)! + 1);
          sisaDistribusi--;
        }
        const updated = hpp.map((x, idx) => {
          if (x.noPO !== noPO) return x;
          const alok = Math.min(alokasi.get(idx) || 0, x.total || 0);
          return { ...x, dibayar: alok, sisaTagihan: Math.max(0, (x.total || 0) - alok), lunas: alok >= (x.total || 0), updatedAt: now };
        });
        const okWrite = await setJSON(HPP_STORAGE, updated);
        setHppDataAll(updated);
        if (!okWrite) alert('⚠️ Penyimpanan browser penuh — hitung ulang sisa PO belum tersimpan. Coba lagi setelah menutup tab lain / menghapus foto lama.');
        sisaSetelah = Math.max(0, total - dibayar);
      }

      // 3. Catatan audit refund (nilaiRefund 0 → kas sudah kembali lewat pembatalan pengeluaran)
      try {
        const rf = JSON.parse(localStorage.getItem(REFUND_STORAGE) || '[]');
        rf.push({
          id: `refpay-${Date.now()}`, noPO, supplierNama: refundPay.supplierNama,
          sku: '-', namaSku: `Refund pembayaran ganda (${refundPay.tanggalBayar} — ${refundPay.dibayarOleh || '-'})`,
          qty: 1, tanggal: todayLocal(), status: 'selesai' as const, nilaiRefund: 0, tujuanKas: 'besar' as const,
        });
        localStorage.setItem(REFUND_STORAGE, JSON.stringify(rf));
        try { window.dispatchEvent(new Event('refund-updated')); } catch {}
      } catch {}

      recordActivity([{ modul: 'keuangan', aksi: 'refund', refLabel: noPO, detail: { jumlah: jml, alasan: 'pembayaran ganda' } }]);
      try { window.dispatchEvent(new Event('pembelian-updated')); } catch {}
      try { window.dispatchEvent(new Event('kas-kecil-updated')); } catch {}

      alert(`↩️ Refund pembayaran ${noPO} sebesar Rp ${jml.toLocaleString('id-ID')} selesai.\n\n🏦 Uang otomatis kembali ke Kas Besar (pengeluaran pembayaran ini dibatalkan).${sisaSetelah > 0 ? `\n\n⚠️ PO ini masih punya SISA Rp ${sisaSetelah.toLocaleString('id-ID')} (selisih koreksi) — sekarang tampil di tab Pembayaran PO untuk dibayar.` : ''}`);
    } catch {
      alert('Gagal memproses refund.');
    } finally {
      setRefundBusy(false);
      setRefundPay(null);
    }
  };

  return (
    <div>
      <div className="mb-1 h-1 w-16 rounded-full bg-gradient-to-r from-indigo-500 to-indigo-300" />
      <h2 className="text-lg font-bold text-slate-800 sm:text-xl">Riwayat Pembayaran</h2>
      <p className="mt-1 text-sm text-slate-500">Log semua pembayaran yang telah dilakukan oleh tim Finance.</p>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl bg-indigo-50 p-3 text-center"><p className="text-2xl font-bold text-indigo-700">{filtered.length}</p><p className="text-xs text-indigo-500">Total Transaksi</p></div>
        <div className="rounded-xl bg-emerald-50 p-3 text-center"><p className="text-2xl font-bold text-emerald-600">Rp {totalDibayar.toLocaleString('id-ID')}</p><p className="text-xs text-emerald-500">Total Dibayar</p></div>
        <div className="rounded-xl bg-slate-50 p-3 text-center"><p className="text-2xl font-bold text-slate-600">{Array.from(new Set(payments.map(p => p.dibayarOleh).filter(Boolean))).length}</p><p className="text-xs text-slate-400">Petugas</p></div>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-3">
        <div>
          <label className="block text-xs text-slate-500 mb-1">Bulan</label>
          <input type="month" value={filterBulan} onChange={e => setFilterBulan(e.target.value)} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none" />
        </div>
        <div className="flex-1 min-w-[180px]">
          <label className="block text-xs text-slate-500 mb-1">Cari PO / Supplier</label>
          <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="Ketik No PO atau supplier…" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none" />
        </div>
        {filterBulan && <button onClick={() => setFilterBulan('')} className="rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-600 hover:bg-slate-200">✕ Clear</button>}
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-100">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="bg-indigo-50 text-xs uppercase text-indigo-600">
              <th className="px-3 py-3 font-semibold">Tgl Bayar</th>
              <th className="px-3 py-3 font-semibold">No PO</th>
              <th className="px-3 py-3 font-semibold hidden sm:table-cell">Supplier</th>
              <th className="px-3 py-3 text-right font-semibold">Jumlah</th>
              <th className="px-3 py-3 font-semibold hidden sm:table-cell">Metode</th>
              <th className="px-3 py-3 font-semibold hidden sm:table-cell">No. Ref</th>
              <th className="px-3 py-3 font-semibold hidden sm:table-cell">Oleh</th>
              <th className="px-3 py-3 text-center font-semibold">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50 bg-white">
            {filtered.length === 0 ? (
              <tr><td colSpan={8} className="px-3 py-8 text-center text-sm text-slate-400">Belum ada riwayat pembayaran.</td></tr>
            ) : filtered.map(p => (
              <tr key={p.id} className="hover:bg-slate-50 transition">
                <td className="px-3 py-2.5 text-xs text-slate-500">{p.tanggalBayar}</td>
                <td className="px-3 py-2.5 font-mono text-xs font-bold text-indigo-700">{p.noPO}</td>
                <td className="px-3 py-2.5 text-xs text-slate-700 hidden sm:table-cell">{p.supplierNama}</td>
                <td className="px-3 py-2.5 text-right text-xs font-bold text-emerald-600">Rp {p.jumlahDibayar.toLocaleString('id-ID')}</td>
                <td className="px-3 py-2.5 text-xs text-slate-500 hidden sm:table-cell">{METODE_OPTIONS.find(m => m.value === p.metode)?.label ?? p.metode}</td>
                <td className="px-3 py-2.5 text-xs text-slate-400 hidden sm:table-cell font-mono">{p.nomorRef}</td>
                <td className="px-3 py-2.5 text-xs text-slate-500 hidden sm:table-cell">{p.dibayarOleh}</td>
                <td className="px-3 py-2.5 text-center">
                  <button onClick={() => setRefundPay(p)} title="Refund / batalkan pembayaran ini (uang kembali ke Kas Besar)"
                    className="rounded-lg bg-red-100 px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-200">↩️</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Modal Refund Pembayaran */}
      {refundPay && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <p className="text-lg font-bold text-slate-800">↩️ Refund Pembayaran</p>
            <div className="mt-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-slate-700">
              <p><span className="font-mono font-bold text-indigo-700">{refundPay.noPO}</span> — {refundPay.supplierNama}</p>
              <p className="mt-1">Rp <strong>{refundPay.jumlahDibayar.toLocaleString('id-ID')}</strong> ({refundPay.tanggalBayar} · {refundPay.dibayarOleh || '-'})</p>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Pembayaran ini akan dibatalkan (mis. pembayaran ganda). 💰 Uang otomatis kembali ke <strong>Kas Besar</strong>, dan sisa tagihan PO dihitung ulang.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setRefundPay(null)} className="rounded-xl bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-600">Batal</button>
              <button onClick={prosesRefundPembayaran} disabled={refundBusy}
                className="rounded-xl bg-red-500 px-4 py-2 text-sm font-semibold text-white disabled:bg-slate-300">
                {refundBusy ? 'Memproses…' : '↩️ Refund Sekarang'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ================================================================ */
/* TAB 4: Arsip Bukti Bayar                                         */
/* ================================================================ */
function ArsipBuktiTab() {
  const [buktiList] = useLocalStorage<BuktiBayar[]>(BUKTI_STORAGE, []);
  const [search, setSearch] = useState('');
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return buktiList.filter(b => {
      if (search && !b.noPO.toLowerCase().includes(search.toLowerCase()) && !b.supplierNama.toLowerCase().includes(search.toLowerCase()) && !b.nomorRef.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [buktiList, search]);

  const handleDelete = async (id: string) => {
    try {
      const raw = await storageGetRaw(BUKTI_STORAGE);
      const list: BuktiBayar[] = raw ? JSON.parse(raw) : [];
      const updated = list.filter(b => b.id !== id);
      if (!await setJSON(BUKTI_STORAGE, updated)) {
        window.alert('Bukti bayar tidak bisa dihapus dari penyimpanan browser.');
        return;
      }
      // Force re-render by reloading — sederhana untuk prototype
      window.location.reload();
    } catch { /* fallback */ }
    setConfirmDelete(null);
  };

  const previewBukti = previewId ? buktiList.find(b => b.id === previewId) : null;

  return (
    <div>
      <div className="mb-1 h-1 w-16 rounded-full bg-gradient-to-r from-indigo-500 to-indigo-300" />
      <h2 className="text-lg font-bold text-slate-800 sm:text-xl">Arsip Bukti Bayar</h2>
      <p className="mt-1 text-sm text-slate-500">Semua bukti screenshot transfer yang diunggah saat konfirmasi pembayaran.</p>

      {/* KPI */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl bg-indigo-50 p-3 text-center"><p className="text-2xl font-bold text-indigo-700">{buktiList.length}</p><p className="text-xs text-indigo-500">Total Arsip</p></div>
        <div className="rounded-xl bg-emerald-50 p-3 text-center"><p className="text-2xl font-bold text-emerald-600">{buktiList.filter(b => b.ocrRawText).length}</p><p className="text-xs text-emerald-500">Dengan OCR</p></div>
        <div className="rounded-xl bg-amber-50 p-3 text-center"><p className="text-2xl font-bold text-amber-600">{new Date().toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}</p><p className="text-xs text-amber-500">Periode</p></div>
      </div>

      {/* Search */}
      <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-3">
        <label className="block text-xs text-slate-500 mb-1">Cari No PO / Supplier / No. Ref</label>
        <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="Ketik untuk mencari…" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none" />
      </div>

      {filtered.length === 0 ? (
        <div className="mt-6 flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white py-12 text-center">
          <span className="text-4xl">🗄️</span>
          <p className="mt-3 text-sm font-medium text-slate-500">Belum ada arsip bukti bayar</p>
          <p className="mt-1 text-xs text-slate-400">Upload bukti transfer saat melakukan konfirmasi pembayaran di tab Pembayaran PO.</p>
        </div>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map(bukti => (
            <div key={bukti.id} className="group rounded-xl border border-slate-200 bg-white p-3 hover:border-indigo-300 hover:shadow-sm transition">
              {/* Thumbnail */}
              <div
                className="relative cursor-pointer overflow-hidden rounded-lg bg-slate-100 h-36 flex items-center justify-center"
                onClick={() => setPreviewId(bukti.id)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={bukti.imageBase64} alt={`Bukti ${bukti.noPO}`} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition flex items-center justify-center">
                  <span className="text-white text-lg opacity-0 group-hover:opacity-100 transition">🔍</span>
                </div>
              </div>

              {/* Info */}
              <div className="mt-2 space-y-1">
                <p className="font-mono text-xs font-bold text-indigo-700">{bukti.noPO}</p>
                <p className="text-xs text-slate-500 truncate">{bukti.supplierNama}</p>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-emerald-600">Rp {bukti.jumlah.toLocaleString('id-ID')}</span>
                  <span className="text-[10px] text-slate-400">{bukti.tanggalBayar}</span>
                </div>
                {bukti.nomorRef && bukti.nomorRef !== '-' && (
                  <p className="text-[10px] text-slate-400 font-mono truncate">Ref: {bukti.nomorRef}</p>
                )}
                {bukti.ocrRawText && (
                  <span className="inline-block rounded bg-indigo-100 px-1.5 py-0.5 text-[9px] text-indigo-500 font-medium">🤖 OCR</span>
                )}
              </div>

              {/* Actions */}
              <div className="mt-2 flex gap-1">
                <button
                  onClick={() => setPreviewId(bukti.id)}
                  className="flex-1 rounded-lg bg-indigo-50 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-100"
                >
                  🔍 Lihat
                </button>
                <button
                  onClick={() => setConfirmDelete(bukti.id)}
                  className="rounded-lg bg-red-50 px-2 py-1 text-xs font-medium text-red-500 hover:bg-red-100"
                >
                  🗑️
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal Preview Gambar */}
      {previewBukti && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setPreviewId(null)}>
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="sticky top-0 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3 rounded-t-2xl">
              <div>
                <p className="text-sm font-bold text-slate-800">{previewBukti.noPO} — {previewBukti.supplierNama}</p>
                <p className="text-xs text-slate-400">{previewBukti.tanggalBayar} · Rp {previewBukti.jumlah.toLocaleString('id-ID')}</p>
              </div>
              <button onClick={() => setPreviewId(null)} className="rounded-full bg-slate-100 p-1.5 text-slate-500 hover:bg-slate-200">✕</button>
            </div>
            <div className="p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previewBukti.imageBase64} alt={`Bukti ${previewBukti.noPO}`} className="w-full rounded-xl border border-slate-100" />
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div><span className="text-slate-400">No. Referensi:</span> <span className="font-mono font-medium text-slate-700">{previewBukti.nomorRef}</span></div>
                <div><span className="text-slate-400">Tanggal Bayar:</span> <span className="font-medium text-slate-700">{previewBukti.tanggalBayar}</span></div>
                <div><span className="text-slate-400">ID Pembayaran:</span> <span className="font-mono text-slate-500">{previewBukti.paymentId}</span></div>
                <div><span className="text-slate-400">Disimpan:</span> <span className="text-slate-500">{new Date(previewBukti.createdAt).toLocaleString('id-ID')}</span></div>
              </div>
              {previewBukti.ocrRawText && (
                <details className="mt-3">
                  <summary className="cursor-pointer text-xs text-slate-400">📄 Hasil OCR Mentah</summary>
                  <pre className="mt-1 max-h-32 overflow-y-auto rounded-lg bg-slate-50 p-2 text-[10px] text-slate-500 whitespace-pre-wrap">{previewBukti.ocrRawText}</pre>
                </details>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Konfirmasi Hapus */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setConfirmDelete(null)}>
          <div className="w-full max-w-xs rounded-2xl bg-white p-5 shadow-2xl" onClick={e => e.stopPropagation()}>
            <p className="text-sm font-bold text-slate-800">Hapus Arsip?</p>
            <p className="mt-1 text-xs text-slate-500">Bukti bayar ini akan dihapus permanen dari arsip. Data pembayaran tetap tersimpan.</p>
            <div className="mt-4 flex gap-2">
              <button onClick={() => setConfirmDelete(null)} className="flex-1 rounded-xl bg-slate-100 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-200">Batal</button>
              <button onClick={() => handleDelete(confirmDelete)} className="flex-1 rounded-xl bg-red-500 py-2 text-sm font-bold text-white hover:bg-red-600">Hapus</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ================================================================ */
/* TAB 5: Refund / Koreksi Keuangan                                  */
/* ================================================================ */
interface RefundItem {
  id: string;
  koreksiId: string;
  noPO: string;
  supplierNama: string;
  sku: string;
  namaSku: string;
  qty: number;
  tanggal: string;
  status: 'menunggu_refund' | 'diproses' | 'selesai';
  nilaiRefund?: number;
  tujuanKas?: 'besar' | 'kecil';  // kas tujuan saat refund selesai
}

const REFUND_STORAGE = 'mma_koreksi_refund';

function RefundTab() {
  const [refundList, setRefundList] = useState<RefundItem[]>([]);
  const [mounted, setMounted] = useState(false);
  // Cache harga beli dari mma_hpp_purchases (IndexedDB) — dibaca async sekali + live update
  const [hppCache, setHppCache] = useState<HppPurchase[]>([]);
  useEffect(() => {
    let cancelled = false;
    const loadHpp = async () => {
      try {
        const raw = await storageGetRaw(HPP_STORAGE);
        if (!cancelled && raw) setHppCache(JSON.parse(raw));
      } catch {}
    };
    void loadHpp();
    const reload = () => void loadHpp();
    window.addEventListener('shared-data-updated', reload);
    window.addEventListener('storage', reload);
    return () => {
      cancelled = true;
      window.removeEventListener('shared-data-updated', reload);
      window.removeEventListener('storage', reload);
    };
  }, []);

  useEffect(() => {
    try { const r = localStorage.getItem(REFUND_STORAGE); if (r) setRefundList(JSON.parse(r)); } catch {}
    setMounted(true);
  }, []);

  useEffect(() => {
    if (mounted) { try { localStorage.setItem(REFUND_STORAGE, JSON.stringify(refundList)); } catch {} }
  }, [refundList, mounted]);

  const getHargaBeli = (noPO: string, sku: string): number => {
    const found = hppCache.find((p: any) => p.noPO === noPO && p.sku === sku);
    return found?.hargaBeli || 0;
  };

  const updateStatus = (id: string, status: RefundItem['status']) => {
    if (status === 'selesai') {
      // Tanya dulu: masuk Kas Besar atau Kas Kecil?
      setPilihKasId(id);
      return;
    }
    const updated = refundList.map(r => r.id === id ? { ...r, status } : r);
    setRefundList(updated);
    localStorage.setItem(REFUND_STORAGE, JSON.stringify(updated));
    try { window.dispatchEvent(new Event('refund-updated')); } catch {}
  };

  // Pilih kas untuk refund
  const [pilihKasId, setPilihKasId] = useState<string | null>(null);
  const selesaikanRefund = (keKasKecil: boolean) => {
    if (!pilihKasId) return;
    const id = pilihKasId;
    const item = refundList.find(r => r.id === id);
    const nilai = item ? (item.nilaiRefund || getHargaBeli(item.noPO, item.sku) * item.qty) : 0;
    const updated = refundList.map(r => r.id === id ? {
      ...r,
      status: 'selesai' as const,
      nilaiRefund: r.nilaiRefund || nilai,
      tujuanKas: (keKasKecil ? 'kecil' : 'besar') as 'besar' | 'kecil',
    } : r);
    setRefundList(updated);
    localStorage.setItem(REFUND_STORAGE, JSON.stringify(updated));
    try { window.dispatchEvent(new Event('refund-updated')); } catch {}
    if (item) recordActivity([{ modul: 'keuangan', aksi: 'refund', refLabel: item.noPO, detail: { nilai, tujuan: keKasKecil ? 'Kas Kecil' : 'Kas Besar', sku: item.sku } }]);

    if (item && nilai > 0) {
      try {
        if (keKasKecil) {
          const kk = JSON.parse(localStorage.getItem(KAS_KECIL_STORAGE) || '[]');
          kk.unshift({
            id: `kk-refund-${Date.now()}`,
            tanggal: todayLocal(),
            jumlah: nilai,
            jenis: 'masuk',
            keterangan: `Refund ${item.noPO} - ${item.namaSku} (${item.supplierNama})`,
            sumber: 'refund',
          });
          localStorage.setItem(KAS_KECIL_STORAGE, JSON.stringify(kk));
          try { window.dispatchEvent(new Event('kas-kecil-updated')); } catch {}
        }
        // Kalau Kas Besar: ditandai tujuanKas='besar' → SaldoKas menambahkan nilai refund
        // ke Kas Besar (uang balik dari supplier, mengembalikan pengeluaran PO yang sudah dicatat).
      } catch {}
    }
    setPilihKasId(null);
  };

  const setNilaiRefund = (id: string, nilai: number) => {
    const updated = refundList.map(r => r.id === id ? { ...r, nilaiRefund: nilai } : r);
    setRefundList(updated);
    localStorage.setItem(REFUND_STORAGE, JSON.stringify(updated));
    try { window.dispatchEvent(new Event('refund-updated')); } catch {}
  };

  const pending = refundList.filter(r => r.status === 'menunggu_refund');
  const totalSelesai = refundList.filter(r => r.status === 'selesai').reduce((s, r) => {
    const harga = r.nilaiRefund || getHargaBeli(r.noPO, r.sku) * r.qty;
    return s + harga;
  }, 0);

  const statusBadge = (status: string) => {
    const map: Record<string, string> = {
      menunggu_refund: 'bg-red-100 text-red-700',
      diproses: 'bg-amber-100 text-amber-700',
      selesai: 'bg-emerald-100 text-emerald-700',
    };
    const label: Record<string, string> = {
      menunggu_refund: '⏳ Menunggu',
      diproses: '🔄 Diproses',
      selesai: '✅ Selesai',
    };
    return <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${map[status]}`}>{label[status]}</span>;
  };

  if (!mounted) return <div className="py-12 text-center text-slate-400">Memuat data refund...</div>;

  return (
    <div>
      <div className="mb-1 h-1 w-16 rounded-full bg-gradient-to-r from-red-500 to-amber-400" />
      <h2 className="text-lg font-bold text-slate-800 sm:text-xl">↩️ Refund / Koreksi Keuangan</h2>
      <p className="mt-1 text-sm text-slate-500">Daftar refund dari koreksi PO Purchasing. Proses pengembalian dana.</p>

      <div className="mt-4 grid grid-cols-3 gap-3">
        <div className="rounded-xl bg-red-50 p-3 text-center"><p className="text-2xl font-bold text-red-600">{pending.length}</p><p className="text-xs text-red-500">Menunggu</p></div>
        <div className="rounded-xl bg-amber-50 p-3 text-center"><p className="text-2xl font-bold text-amber-600">{refundList.filter(r => r.status === 'diproses').length}</p><p className="text-xs text-amber-500">Diproses</p></div>
        <div className="rounded-xl bg-emerald-50 p-3 text-center"><p className="text-2xl font-bold text-emerald-600">Rp {totalSelesai.toLocaleString('id-ID')}</p><p className="text-xs text-emerald-500">Total Selesai</p></div>
      </div>

      {pending.length > 0 && (
        <div className="mt-4">
          <p className="text-sm font-bold text-red-700 mb-2">⏳ Perlu Diproses ({pending.length})</p>
          <div className="space-y-2">
            {pending.map(r => {
              const hargaSatuan = getHargaBeli(r.noPO, r.sku);
              const estimasi = r.nilaiRefund || (hargaSatuan * r.qty);
              return (
                <div key={r.id} className="rounded-xl border-2 border-red-200 bg-red-50/50 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex-1">
                      <p className="text-sm font-bold text-slate-800">
                        <span className="font-mono text-red-600">{r.noPO}</span>
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {r.sku} — {r.namaSku} ×{r.qty} · {r.supplierNama}
                      </p>
                      <div className="flex items-center gap-3 mt-2">
                        <span className="text-xs text-slate-500">Nilai Refund:</span>
                        <input type="number" value={r.nilaiRefund || estimasi}
                          onChange={e => setNilaiRefund(r.id, +e.target.value)}
                          className="w-40 rounded-lg border px-2 py-1 text-xs font-bold text-slate-700" />
                        <span className="text-[10px] text-slate-400">Estimasi: Rp {(hargaSatuan * r.qty).toLocaleString('id-ID')}</span>
                      </div>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <button onClick={() => updateStatus(r.id, 'diproses')}
                        className="rounded-lg bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-200">🔄 Proses</button>
                      <button onClick={() => updateStatus(r.id, 'selesai')}
                        className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600">✅ Selesai</button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {refundList.filter(r => r.status !== 'menunggu_refund').length > 0 && (
        <div className="mt-6">
          <p className="text-sm font-bold text-slate-700 mb-2">📋 Riwayat Refund</p>
          <div className="overflow-x-auto rounded-xl border border-slate-100">
            <table className="w-full text-left text-xs">
              <thead><tr className="bg-slate-50 text-xs uppercase text-slate-500">
                {['No PO','SKU','Nama','Qty','Supplier','Nilai','Status'].map(c => <th key={c} className="px-3 py-2 font-semibold">{c}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-slate-50 bg-white">
                {refundList.filter(r => r.status !== 'menunggu_refund').map(r => {
                  const harga = r.nilaiRefund || getHargaBeli(r.noPO, r.sku) * r.qty;
                  return (
                    <tr key={r.id}>
                      <td className="px-3 py-2 font-mono text-[10px] text-indigo-600">{r.noPO}</td>
                      <td className="px-3 py-2 font-mono text-[10px]">{r.sku}</td>
                      <td className="px-3 py-2 text-slate-700">{r.namaSku}</td>
                      <td className="px-3 py-2 text-center">{r.qty}</td>
                      <td className="px-3 py-2 text-[10px]">{r.supplierNama}</td>
                      <td className="px-3 py-2 font-semibold">Rp {harga.toLocaleString('id-ID')}</td>
                      <td className="px-3 py-2">{statusBadge(r.status)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {refundList.length === 0 && (
        <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-slate-50 py-12 text-center">
          <p className="text-4xl">💰</p>
          <p className="mt-2 text-sm font-semibold text-slate-500">Belum ada refund</p>
          <p className="text-xs text-slate-400 mt-1">Refund muncul saat Purchasing menandai koreksi sebagai "Retur".</p>
        </div>
      )}

      {/* Modal Pilih Kas — refund mau masuk mana? */}
      {pilihKasId && (() => {
        const item = refundList.find(r => r.id === pilihKasId);
        const nilai = item ? (item.nilaiRefund || getHargaBeli(item.noPO, item.sku) * item.qty) : 0;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setPilihKasId(null)}>
            <div className="w-full max-w-xs rounded-2xl bg-white shadow-2xl" onClick={e => e.stopPropagation()}>
              <div className="px-5 py-4 text-center">
                <p className="text-lg">💰</p>
                <p className="text-sm font-bold text-slate-800 mt-2">Refund Selesai</p>
                <p className="text-xs text-slate-500 mt-1">
                  {item?.noPO} — {item?.namaSku}<br />
                  Nilai: <strong>Rp {nilai.toLocaleString('id-ID')}</strong>
                </p>
                <p className="text-xs text-slate-500 mt-3">Uang refund masuk ke:</p>
              </div>
              <div className="flex gap-2 px-5 pb-5">
                <button
                  onClick={() => selesaikanRefund(false)}
                  className="flex-1 rounded-xl bg-emerald-500 py-3 text-sm font-bold text-white hover:bg-emerald-600"
                >
                  🏦 Kas Besar<br /><span className="text-[10px] font-normal">(Bank / Modal)</span>
                </button>
                <button
                  onClick={() => selesaikanRefund(true)}
                  className="flex-1 rounded-xl bg-amber-500 py-3 text-sm font-bold text-white hover:bg-amber-600"
                >
                  🪙 Kas Kecil<br /><span className="text-[10px] font-normal">(Cash / Operasional)</span>
                </button>
              </div>
              <button onClick={() => setPilihKasId(null)}
                className="w-full border-t border-slate-200 py-2 text-xs text-slate-400 hover:text-slate-600">Batal</button>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
