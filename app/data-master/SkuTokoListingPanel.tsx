'use client';

import { useCallback, useEffect, useState } from 'react';
import { rupiah, ringkasListing, hitungListing } from '@/app/lib/skuTokoListing';
import { SkuTayangKeTokoLain } from './SkuTayangKeTokoLain';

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
  /** Harga usulan dihitung di klien dari HPP + fee toko + target margin. */
  hargaUsulan?: number | null;
  selisih?: number | null;
  targetMargin?: number;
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

  const ringkasan = ringkasListing(listings);
  const terpetakan = new Set(listings.map(l => l.tokoMpId));
  const belumSinkron = tokoList.filter(t => !terpetakan.has(t.id));
  const hppAktual = hpp > 0 ? hpp : null;

  /** Hitung harga usulan per listing memakai setelan fee & target margin tokonya. */
  const usulan = (l: Listing) => {
    const toko = tokoList.find(t => t.id === l.tokoMpId);
    if (!toko) return null;
    return hitungListing({
      hargaReal: l.hargaReal || 0,
      feePersen: (toko.persenFee || 0) + (toko.feeLain || 0),
      feeNominal: toko.feeNominal || 0,
      hpp: hppAktual || 0,
      targetMargin: toko.targetMargin || 0,
      pajakPersen: toko.pajakPersen || 0,
      operasionalPersen: toko.operasionalPersen || 0,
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
              </div>
              <div className="mt-1.5 grid grid-cols-3 gap-x-2 gap-y-0.5 text-[10px]">
                <span className="text-slate-400">Harga real</span>
                <span className="col-span-2 font-semibold text-slate-800">{rupiah(l.hargaReal)}</span>
                {(() => {
                  const u = usulan(l);
                  if (!u || u.hargaUsulan === null) return null;
                  // Acuan: margin aktual vs target (bukan selisih harga).
                  const kurang = !u.targetTercapai;
                  const selisihTampil = u.selisih !== null ? Math.abs(u.selisih) : 0;
                  return (
                    <>
                      <span className="text-slate-400">Harga usulan</span>
                      <span className="col-span-2 flex flex-wrap items-center gap-1 font-semibold text-brand-700">
                        {rupiah(u.hargaUsulan)}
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
