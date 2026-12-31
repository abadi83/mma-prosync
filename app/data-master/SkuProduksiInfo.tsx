'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { rupiah } from '@/app/lib/skuTokoListing';

/* ── Tipe bentuk data dari GET /api/sku-komponen?skuOlahanId=<id> ── */

/** Satu baris komponen/bahan SKU produksi. */
export interface KomponenRingkas {
  id: string;
  tipe: 'bahan_master' | 'bahan_manual' | 'jasa';
  komponenSkuId: string | null;
  /** Kode SKU bahan di Master SKU (kosong untuk bahan manual / jasa). */
  komponenSku: string;
  /** Nama bahan dari Master SKU (kosong untuk bahan manual / jasa). */
  komponenNama: string;
  namaBebas: string;
  /** Nama yang ditampilkan (master → nama master, lainnya → nama bebas). */
  nama: string;
  qty: number;
  hargaSatuan: number;
  subtotal: number;
  satuan: string;
}

/** Hasil muat komponen: daftar + total HPP. */
interface MuatanKomponen {
  komponen: KomponenRingkas[];
  totalHpp: number;
}

const TIPE_LABEL: Record<KomponenRingkas['tipe'], { teks: string; kelas: string }> = {
  bahan_master: { teks: '🔗 MASTER', kelas: 'bg-violet-100 text-violet-700' },
  bahan_manual: { teks: '📝 MANUAL', kelas: 'bg-slate-100 text-slate-600' },
  jasa: { teks: '🔨 JASA', kelas: 'bg-amber-100 text-amber-700' },
};

/** Normalisasi baris dari API (tipe & angka bisa datang sebagai string). */
function mapKomponen(r: any): KomponenRingkas {
  const tipe: KomponenRingkas['tipe'] =
    r?.tipe === 'bahan_master' || r?.tipe === 'jasa' ? r.tipe : 'bahan_manual';
  const qty = Number(r?.qty) || 0;
  const hargaSatuan = Number(r?.hargaSatuan) || 0;
  const komponenNama = r?.komponenNama || '';
  const namaBebas = r?.namaBebas || '';
  return {
    id: String(r?.id || `${tipe}-${r?.urutan ?? (komponenNama || namaBebas)}`),
    tipe,
    komponenSkuId: r?.komponenSkuId || null,
    komponenSku: r?.komponenSku || '',
    komponenNama,
    namaBebas,
    nama: r?.nama || (tipe === 'bahan_master' ? komponenNama : namaBebas),
    qty,
    hargaSatuan,
    subtotal: Number(r?.subtotal) || Math.round(qty * hargaSatuan),
    satuan: r?.satuan || 'pcs',
  };
}

/**
 * Ambil komponen + HPP satu SKU produksi.
 * `aktif = false` melewati request (SKU bukan produksi / panel belum perlu dimuat).
 */
export function useKomponenProduksi(skuOlahanId: string | null | undefined, aktif = true) {
  const [data, setData] = useState<MuatanKomponen | null>(null);
  const [memuat, setMemuat] = useState(false);
  const [galat, setGalat] = useState(false);

  useEffect(() => {
    if (!skuOlahanId || !aktif) {
      setData(null); setMemuat(false); setGalat(false);
      return;
    }
    let batal = false;
    setMemuat(true); setGalat(false);
    fetch(`/api/sku-komponen?skuOlahanId=${encodeURIComponent(skuOlahanId)}`)
      .then(async r => ({ ok: r.ok, json: await r.json().catch(() => null) }))
      .then(({ ok, json }) => {
        if (batal) return;
        if (!ok || !json || !Array.isArray(json.komponen)) { setGalat(true); setData(null); return; }
        const komponen: KomponenRingkas[] = json.komponen.map(mapKomponen);
        const totalHpp = Number(json.totalHpp) || komponen.reduce((s, k) => s + k.subtotal, 0);
        setData({ komponen, totalHpp });
      })
      .catch(() => { if (!batal) { setGalat(true); setData(null); } })
      .finally(() => { if (!batal) setMemuat(false); });
    return () => { batal = true; };
  }, [skuOlahanId, aktif]);

  /** Rincian subtotal per jenis komponen (master / manual / jasa). */
  const ringkas = useMemo(() => {
    const komponen = data?.komponen || [];
    const jumlah = (tipe: KomponenRingkas['tipe']) => komponen.filter(k => k.tipe === tipe).length;
    const subtotal = (tipe: KomponenRingkas['tipe']) =>
      komponen.filter(k => k.tipe === tipe).reduce((s, k) => s + k.subtotal, 0);
    return {
      jumlahMaster: jumlah('bahan_master'),
      jumlahManual: jumlah('bahan_manual'),
      jumlahJasa: jumlah('jasa'),
      subMaster: subtotal('bahan_master'),
      subManual: subtotal('bahan_manual'),
      subJasa: subtotal('jasa'),
    };
  }, [data]);

  return { komponen: data?.komponen || [], totalHpp: data?.totalHpp || 0, ringkas, memuat, galat };
}

/**
 * Label penanda SKU produksi: latar HITAM, tulisan PUTIH.
 * Dipakai di Preview (Detail SKU), form Ubah SKU (tab Data Dasar), dan
 * form/Ubah SKU Produksi agar penandanya konsisten.
 */
export function LabelSkuProduksi({ hpp, className = '' }: { hpp?: number; className?: string }) {
  const nilai = Number(hpp) || 0;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full bg-black px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white ${className}`}
      title={nilai > 0
        ? `SKU produksi (rakitan) — HPP ${rupiah(nilai)}`
        : 'SKU produksi (rakitan) — HPP belum dihitung'}
    >
      🔧 SKU Produksi
    </span>
  );
}

/**
 * Daftar komponen/bahan SKU produksi (bahan master, bahan manual, biaya jasa)
 * beserta subtotal & total HPP — hanya-baca.
 *
 * Dipakai di dua tempat tanpa mengubah alur simpan:
 *  - Preview popup (Detail SKU).
 *  - Tab Data Dasar pada form Ubah SKU (dengan tautan ke tab 🔧 SKU Produksi).
 */
export function PanelKomponenProduksi({ skuOlahanId, hppCadangan = 0, catatan }: {
  /** id SKU produksi (sama dengan id SKU di master). */
  skuOlahanId: string;
  /** HPP tersimpan di master — dipakai bila rincian komponen tidak tersedia. */
  hppCadangan?: number;
  /** Catatan tambahan di bawah daftar (mis. tautan ke tab SKU Produksi). */
  catatan?: React.ReactNode;
}) {
  const { komponen, totalHpp, ringkas, memuat, galat } = useKomponenProduksi(skuOlahanId);
  const total = totalHpp > 0 ? totalHpp : Number(hppCadangan) || 0;

  return (
    <section className="rounded-xl border border-violet-200 bg-violet-50/60 p-2.5" aria-label="Komponen SKU produksi">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <p className="text-xs font-bold text-violet-800">🧱 Komponen &amp; Bahan</p>
        <span className="rounded-full bg-black px-2 py-0.5 text-[10px] font-bold text-white">{rupiah(total)}</span>
      </div>

      {memuat ? (
        <p className="mt-1.5 text-[11px] text-slate-400">⏳ Memuat komponen…</p>
      ) : komponen.length === 0 ? (
        <p className="mt-1.5 text-[11px] text-slate-500">
          {galat ? 'Komponen tidak bisa dimuat.' : 'Belum ada komponen bahan atau biaya jasa.'}
          {total > 0 && <span className="ml-1 text-slate-400">HPP tersimpan {rupiah(total)}.</span>}
        </p>
      ) : (
        <>
          <ul className="mt-1.5 space-y-1">
            {komponen.map(k => (
              <li key={k.id} className="flex flex-wrap items-center gap-1.5 rounded-lg bg-white px-2 py-1 text-[11px]">
                <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${TIPE_LABEL[k.tipe].kelas}`}>
                  {TIPE_LABEL[k.tipe].teks}
                </span>
                {k.komponenSku && <span className="font-mono text-[10px] font-semibold text-violet-700">{k.komponenSku}</span>}
                <span className="min-w-0 flex-1 truncate text-slate-700" title={k.nama}>{k.nama || '-'}</span>
                <span className="text-[10px] text-slate-500">
                  {k.tipe === 'jasa' ? '-' : `${k.qty} ${k.satuan}`} × {rupiah(k.hargaSatuan)}
                </span>
                <span className="font-semibold text-slate-800">{rupiah(k.subtotal)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[10px] text-slate-500">
            <span>Master ({ringkas.jumlahMaster}): <strong className="text-slate-700">{rupiah(ringkas.subMaster)}</strong></span>
            <span>Manual ({ringkas.jumlahManual}): <strong className="text-slate-700">{rupiah(ringkas.subManual)}</strong></span>
            <span>Jasa ({ringkas.jumlahJasa}): <strong className="text-slate-700">{rupiah(ringkas.subJasa)}</strong></span>
          </p>
        </>
      )}

      {catatan && <div className="mt-1.5">{catatan}</div>}
    </section>
  );
}
