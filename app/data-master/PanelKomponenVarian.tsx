'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { rupiah } from '@/app/lib/skuTokoListing';

/** Satu baris komponen SKU Varian (dari GET /api/sku-varian?skuVarianId=). */
interface KomponenRingkas {
  id: string;
  tipe: 'sku' | 'bahan_manual' | 'jasa' | 'packaging';
  komponenSku: string;
  nama: string;
  qty: number;
  hargaSatuan: number;
  subtotal: number;
  satuan: string;
}

const TIPE_LABEL: Record<KomponenRingkas['tipe'], { teks: string; kelas: string }> = {
  sku: { teks: '🔗 SKU', kelas: 'bg-teal-100 text-teal-700' },
  bahan_manual: { teks: '📝 MANUAL', kelas: 'bg-slate-100 text-slate-600' },
  jasa: { teks: '🔨 JASA', kelas: 'bg-amber-100 text-amber-700' },
  packaging: { teks: '📦 PACKING', kelas: 'bg-sky-100 text-sky-700' },
};

function mapKomponen(r: any): KomponenRingkas {
  const tipe: KomponenRingkas['tipe'] =
    ['sku', 'jasa', 'packaging', 'bahan_manual'].includes(r?.tipe) ? r.tipe : 'bahan_manual';
  const qty = Number(r?.qty) || 0;
  const hargaSatuan = Number(r?.hargaSatuan) || 0;
  return {
    id: String(r?.id || `${tipe}-${r?.urutan ?? (r?.komponenNama || r?.namaBebas)}`),
    tipe,
    komponenSku: r?.komponenSku || '',
    nama: r?.nama || r?.komponenNama || r?.namaBebas || '',
    qty,
    hargaSatuan,
    subtotal: Number(r?.subtotal) || Math.round(qty * hargaSatuan),
    satuan: r?.satuan || 'pcs',
  };
}

/**
 * Panel komponen SKU Varian (hanya-baca) untuk Detail/Preview SKU.
 * Menampilkan komponen penyusun (SKU), packaging, bahan manual, dan jasa
 * beserta subtotal & total HPP — mencerminkan isian di editor SKU Varian.
 */
export function PanelKomponenVarian({ skuVarianId, hppCadangan = 0, catatan }: {
  skuVarianId: string;
  hppCadangan?: number;
  catatan?: React.ReactNode;
}) {
  const [komponen, setKomponen] = useState<KomponenRingkas[]>([]);
  const [totalHpp, setTotalHpp] = useState(0);
  const [memuat, setMemuat] = useState(false);
  const [galat, setGalat] = useState(false);

  useEffect(() => {
    if (!skuVarianId) {
      setKomponen([]); setTotalHpp(0); setMemuat(false); setGalat(false);
      return;
    }
    let batal = false;
    setMemuat(true); setGalat(false);
    fetch(`/api/sku-varian?skuVarianId=${encodeURIComponent(skuVarianId)}`)
      .then(async r => ({ ok: r.ok, json: await r.json().catch(() => null) }))
      .then(({ ok, json }) => {
        if (batal) return;
        if (!ok || !json || !Array.isArray(json.komponen)) { setGalat(true); setKomponen([]); return; }
        const list: KomponenRingkas[] = json.komponen.map(mapKomponen);
        setKomponen(list);
        setTotalHpp(Number(json.totalHpp) || list.reduce((s, k) => s + k.subtotal, 0));
      })
      .catch(() => { if (!batal) { setGalat(true); setKomponen([]); } })
      .finally(() => { if (!batal) setMemuat(false); });
    return () => { batal = true; };
  }, [skuVarianId]);

  const ringkas = useMemo(() => {
    const jumlah = (t: KomponenRingkas['tipe']) => komponen.filter(k => k.tipe === t).length;
    const subtotal = (t: KomponenRingkas['tipe']) => komponen.filter(k => k.tipe === t).reduce((s, k) => s + k.subtotal, 0);
    return {
      jSku: jumlah('sku'), jPacking: jumlah('packaging'), jManual: jumlah('bahan_manual'), jJasa: jumlah('jasa'),
      sSku: subtotal('sku'), sPacking: subtotal('packaging'), sManual: subtotal('bahan_manual'), sJasa: subtotal('jasa'),
    };
  }, [komponen]);

  const total = totalHpp > 0 ? totalHpp : Number(hppCadangan) || 0;

  return (
    <section className="rounded-xl border border-teal-200 bg-teal-50/60 p-2.5" aria-label="Komponen SKU varian">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <p className="text-xs font-bold text-teal-800">🔗 Komponen SKU Varian</p>
        <span className="rounded-full bg-teal-600 px-2 py-0.5 text-[10px] font-bold text-white">{rupiah(total)}</span>
      </div>

      {memuat ? (
        <p className="mt-1.5 text-[11px] text-slate-400">⏳ Memuat komponen…</p>
      ) : komponen.length === 0 ? (
        <p className="mt-1.5 text-[11px] text-slate-500">
          {galat ? 'Komponen tidak bisa dimuat.' : 'Belum ada komponen SKU Varian.'}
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
                {k.komponenSku && <span className="font-mono text-[10px] font-semibold text-teal-700">{k.komponenSku}</span>}
                <span className="min-w-0 flex-1 truncate text-slate-700" title={k.nama}>{k.nama || '-'}</span>
                <span className="text-[10px] text-slate-500">
                  {k.tipe === 'jasa' ? '-' : `${k.qty} ${k.satuan}`} × {rupiah(k.hargaSatuan)}
                </span>
                <span className="font-semibold text-slate-800">{rupiah(k.subtotal)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[10px] text-slate-500">
            {ringkas.jSku > 0 && <span>SKU ({ringkas.jSku}): <strong className="text-slate-700">{rupiah(ringkas.sSku)}</strong></span>}
            {ringkas.jPacking > 0 && <span>Packaging ({ringkas.jPacking}): <strong className="text-slate-700">{rupiah(ringkas.sPacking)}</strong></span>}
            {ringkas.jManual > 0 && <span>Manual ({ringkas.jManual}): <strong className="text-slate-700">{rupiah(ringkas.sManual)}</strong></span>}
            {ringkas.jJasa > 0 && <span>Jasa ({ringkas.jJasa}): <strong className="text-slate-700">{rupiah(ringkas.sJasa)}</strong></span>}
          </p>
        </>
      )}

      {catatan && <div className="mt-1.5">{catatan}</div>}
    </section>
  );
}

