'use client';

import React, { useState } from 'react';
import { useApiList } from '@/app/hooks/useApiList';
import { TokoItem } from '@/app/services/marketplaceTokoService';
import { ModalForm, ModalConfirm } from './modals';

const MARKETPLACES = ['Shopee', 'Tokopedia', 'Lazada', 'TikTok Shop', 'Website'];

const KOSONG = { nama: '', marketplace: '', link: '', persenFee: '', feeNominal: '', feeLain: '', targetMargin: '', pajakPersen: '', operasionalPersen: '' };

/** Referensi margin berdasarkan total potongan (fee + operasional). */
const SARAN_MARGIN = [
  { sampai: 10, label: '≤ 10%', margin: '25 – 40%', ket: 'Sangat ringan — ruang margin lebar' },
  { sampai: 15, label: '11 – 15%', margin: '20 – 35%', ket: 'Ringan — masih kompetitif' },
  { sampai: 20, label: '16 – 20%', margin: '15 – 30%', ket: 'Sedang' },
  { sampai: 25, label: '21 – 25%', margin: '12 – 22%', ket: 'Cukup berat — cek harga pasar' },
  { sampai: 30, label: '26 – 30%', margin: '10 – 18%', ket: 'Berat — margin tipis' },
  { sampai: 40, label: '31 – 40%', margin: '8 – 15%', ket: 'Sangat berat — banyak SKU tak layak' },
  { sampai: 101, label: '> 40%', margin: '≤ 10%', ket: 'Kritis — pertimbangkan kanal lain' },
];

export function TokoTab() {
  const { items: list, create, update, remove } = useApiList<TokoItem>({ endpoint: '/api/marketplace-toko' });
  const [show, setShow] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [delId, setDelId] = useState<string | null>(null);
  const [f, setF] = useState(KOSONG);
  const [err, setErr] = useState('');
  const [hitungUlang, setHitungUlang] = useState<{ loading: boolean; pesan: string }>({ loading: false, pesan: '' });

  /** Hitung ulang fee/laba semua listing toko ini memakai setelan terkini. */
  const jalankanHitungUlang = async (tokoMpId: string, nama: string) => {
    setHitungUlang({ loading: true, pesan: '' });
    try {
      const res = await fetch('/api/sku-toko-listing/hitung-ulang', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tokoMpId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setHitungUlang({ loading: false, pesan: data?.error || 'Gagal menghitung ulang.' });
        return;
      }
      setHitungUlang({ loading: false, pesan: `✅ ${data.diperbarui} item ${nama} dihitung ulang.` });
    } catch {
      setHitungUlang({ loading: false, pesan: 'Gagal menghitung ulang.' });
    }
  };

  const reset = () => { setF(KOSONG); setErr(''); setEditId(null); };
  const openAdd = () => { reset(); setShow(true); };
  const openEdit = (t: TokoItem) => {
    setF({
      nama: t.nama,
      marketplace: t.marketplace,
      link: t.link,
      persenFee: String(t.persenFee ?? 0),
      feeNominal: String(t.feeNominal ?? 0),
      feeLain: String(t.feeLain ?? 0),
      targetMargin: String(t.targetMargin ?? 0),
      pajakPersen: String(t.pajakPersen ?? 0),
      operasionalPersen: String(t.operasionalPersen ?? 0),
    });
    setEditId(t.id); setShow(true);
  };

  const save = async () => {
    if (!f.nama.trim() || !f.marketplace.trim()) { setErr('Nama dan marketplace wajib.'); return; }
    const payload = {
      ...f,
      persenFee: +f.persenFee || 0,
      feeNominal: +f.feeNominal || 0,
      feeLain: +f.feeLain || 0,
      targetMargin: +f.targetMargin || 0,
      pajakPersen: +f.pajakPersen || 0,
      operasionalPersen: +f.operasionalPersen || 0,
    };
    if (editId) await update(editId, payload);
    else await create(payload);
    setShow(false); reset();
  };

  /** Contoh perhitungan fee untuk harga Rp 100.000 agar setelan mudah dipahami. */
  const contoh = (t: { persenFee: number; feeNominal: number; feeLain: number; operasionalPersen?: number }, harga = 100000) => {
    const persen = (+t.persenFee || 0) + (+t.feeLain || 0) + (+(t.operasionalPersen ?? 0) || 0);
    return Math.round(harga - (harga * persen / 100) - (+t.feeNominal || 0));
  };

  return (
    <div>
      <div className="mb-1 h-1 w-16 rounded-full bg-gradient-to-r from-brand-500 to-brand-300" />
      <div className="flex items-center justify-between">
        <div><h2 className="text-lg font-bold text-slate-800 sm:text-xl">🏬 Toko Marketplace</h2><p className="text-sm text-slate-500">{list.length} toko</p></div>
        <button onClick={openAdd} className="rounded-xl bg-brand-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-700">+ Tambah</button>
      </div>
      {show && <ModalForm title={editId ? '✏️ Ubah Toko' : '➕ Tambah Toko'} error={err} onCancel={() => setShow(false)} onSave={save}>
        <input value={f.nama} onChange={e => setF({ ...f, nama: e.target.value })} placeholder="Nama toko" className="w-full rounded-xl border px-3 py-2 text-sm mb-2" />
        <select value={f.marketplace} onChange={e => setF({ ...f, marketplace: e.target.value })} className="w-full rounded-xl border px-3 py-2 text-sm mb-2 bg-white">
          <option value="">Pilih Marketplace</option>
          {MARKETPLACES.map(m => <option key={m} value={m}>{m}</option>)}
        </select>
        <input value={f.link} onChange={e => setF({ ...f, link: e.target.value })} placeholder="Link toko" className="w-full rounded-xl border px-3 py-2 text-sm mb-2" />

        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-2.5">
          <p className="mb-1.5 text-[11px] font-bold text-slate-600">💸 Potongan Marketplace</p>
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-0.5">
              <span className="text-[10px] font-semibold text-slate-500">Fee MP (%)</span>
              <input value={f.persenFee} onChange={e => setF({ ...f, persenFee: e.target.value })} placeholder="8" type="number" step="0.1"
                className="rounded-lg border px-2 py-1 text-sm" />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[10px] font-semibold text-slate-500">Biaya lain (%)</span>
              <input value={f.feeLain} onChange={e => setF({ ...f, feeLain: e.target.value })} placeholder="1.1" type="number" step="0.1"
                className="rounded-lg border px-2 py-1 text-sm" />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[10px] font-semibold text-slate-500">Biaya tetap (Rp)</span>
              <input value={f.feeNominal} onChange={e => setF({ ...f, feeNominal: e.target.value })} placeholder="1250" type="number"
                className="rounded-lg border px-2 py-1 text-sm" />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[10px] font-semibold text-slate-500">Target margin (%)</span>
              <input value={f.targetMargin} onChange={e => setF({ ...f, targetMargin: e.target.value })} placeholder="25" type="number" step="0.1"
                className="rounded-lg border px-2 py-1 text-sm" />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[10px] font-semibold text-slate-500">Pajak / PPN (%)</span>
              <input value={f.pajakPersen} onChange={e => setF({ ...f, pajakPersen: e.target.value })} placeholder="11" type="number" step="0.1"
                className="rounded-lg border px-2 py-1 text-sm" />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[10px] font-semibold text-slate-500">Operasional (%)</span>
              <input value={f.operasionalPersen} onChange={e => setF({ ...f, operasionalPersen: e.target.value })} placeholder="5" type="number" step="0.1"
                className="rounded-lg border px-2 py-1 text-sm" />
            </label>
          </div>
          <p className="mt-1.5 text-[10px] leading-relaxed text-slate-500">
            Contoh harga jual Rp 100.000 → diterima{' '}
            <strong className="text-brand-700">
              Rp {contoh({ persenFee: +f.persenFee || 0, feeLain: +f.feeLain || 0, feeNominal: +f.feeNominal || 0 }).toLocaleString('id-ID')}
            </strong>.
            Pajak menaikkan HPP (HPP × (1 + pajak%)), target margin dipakai untuk <strong>harga usulan</strong>.
          </p>
        </div>
      </ModalForm>}
      {delId && <ModalConfirm title="🗑️ Hapus Toko" msg="Yakin hapus toko ini?" onCancel={() => setDelId(null)} onConfirm={async () => { await remove(delId); setDelId(null); }} />}

      {hitungUlang.pesan && (
        <p className={`mt-3 rounded-lg px-3 py-2 text-xs font-semibold ${hitungUlang.pesan.startsWith('✅') ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>
          {hitungUlang.pesan}
        </p>
      )}

      <p className="mt-2 text-[10px] text-slate-400">
        💡 Mengubah Fee / Pajak / Operasional / Margin otomatis menghitung ulang listing toko tersebut.
        Tombol <strong>⟳</strong> untuk menghitung ulang manual bila perlu.
      </p>
      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-100">
        <table className="w-full text-left text-sm">
          <thead><tr className="bg-brand-50 text-xs uppercase text-brand-500">{['Nama','Marketplace','Link','Fee MP','Biaya Lain','Biaya Tetap','Pajak','Operasional','Margin','Terima (Rp100rb)','Aksi'].map(c => <th key={c} className="px-3 py-3 font-semibold">{c}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-50 bg-white">
            {list.map((t, i) => (
              <tr key={t.id} className={i % 2 === 0 ? 'bg-white' : 'bg-slate-50/30'}>
                <td className="px-3 py-3 font-medium text-slate-800">{t.nama}</td>
                <td className="px-3 py-3 text-slate-600">{t.marketplace}</td>
                <td className="px-3 py-3 text-slate-600">{t.link ? <a href={t.link} target="_blank" rel="noreferrer" className="text-brand-600 underline text-xs">Buka</a> : '-'}</td>
                <td className="px-3 py-3 text-slate-600">{t.persenFee || 0}%</td>
                <td className="px-3 py-3 text-slate-600">{t.feeLain || 0}%</td>
                <td className="px-3 py-3 text-slate-600">{t.feeNominal ? `Rp ${t.feeNominal.toLocaleString('id-ID')}` : '-'}</td>
                <td className="px-3 py-3 text-slate-600">{t.pajakPersen || 0}%</td>
                <td className="px-3 py-3 text-slate-600">{t.operasionalPersen || 0}%</td>
                <td className="px-3 py-3 text-slate-600">{t.targetMargin || 0}%</td>
                <td className="px-3 py-3 font-semibold text-brand-700">Rp {contoh(t).toLocaleString('id-ID')}</td>
                <td className="px-3 py-3"><div className="flex gap-1"><button onClick={() => openEdit(t)} className="rounded-lg bg-brand-100 px-2 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-200">✏️</button><button onClick={() => void jalankanHitungUlang(t.id, `${t.marketplace} — ${t.nama}`)} disabled={hitungUlang.loading} title="Hitung ulang fee & laba listing toko ini memakai setelan terkini" className="rounded-lg bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-200 disabled:opacity-50">⟳</button><button onClick={() => setDelId(t.id)} className="rounded-lg bg-red-100 px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-200">🗑️</button></div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ── Referensi margin berdasarkan total potongan ── */}
      <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-4">
        <p className="text-sm font-bold text-slate-800">📊 Referensi Target Margin</p>
        <p className="mt-0.5 text-xs text-slate-500">
          Total potongan = Fee MP + Biaya lain + Operasional. Makin besar potongan, makin kecil margin yang bisa dijaga.
        </p>
        <div className="mt-3 overflow-x-auto rounded-xl border border-slate-100">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-brand-50 text-[11px] uppercase text-brand-500">
                <th className="px-3 py-2 font-semibold">Total Potongan</th>
                <th className="px-3 py-2 font-semibold">Saran Margin</th>
                <th className="px-3 py-2 font-semibold">Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {SARAN_MARGIN.map((s, i) => (
                <tr key={i} className={i % 2 === 0 ? 'bg-white' : 'bg-slate-50/30'}>
                  <td className="px-3 py-2 font-semibold text-slate-700">{s.label}</td>
                  <td className="px-3 py-2 font-bold text-brand-700">{s.margin}</td>
                  <td className="px-3 py-2 text-slate-500">{s.ket}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-2 space-y-0.5 text-[10px] leading-relaxed text-slate-400">
          <p>• <strong>Margin</strong> = laba ÷ uang diterima (setelah fee &amp; operasional). Maks 100%.</p>
          <p>• Batas: fee + biaya lain + operasional + margin <strong>harus &lt; 100%</strong>, kalau tidak harga usulan tidak bisa dihitung.</p>
          <p>• Contoh: potongan 30% + margin 40% = 70% → harga usulan ≈ 3,3× HPP. Cek harga pasar sebelum dipakai.</p>
        </div>
      </div>
    </div>
  );
}
