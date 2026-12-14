'use client';

import React, { useEffect, useState } from 'react';
import type { AgregasiRow } from '@/app/context/AgregasiContext';
import { marketplaceKey, type ErpStore } from '@/app/lib/finKamiStores';
import { matchFinKamiWarehouse } from '@/app/lib/finKamiWarehouseMatch';
import { advancePilot } from '@/app/lib/finKamiPilotStage';

type Snapshot = { date: string; store: ErpStore; orders: Parameters<typeof matchFinKamiWarehouse>[0][] };
const alias = (name: string) => (name.split('—')[1]?.trim() || name.trim()).toLowerCase();

export function FinKamiWarehousePilot({ rows }: { rows: AgregasiRow[] }) {
  const [enabled, setEnabled] = useState(false);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [error, setError] = useState('');
  const [selection, setSelection] = useState('');
  const [code, setCode] = useState('');
  const [resi, setResi] = useState('');
  const [stage, setStage] = useState(0);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    const load = async () => {
      try {
        const res = await fetch('/api/finkami/warehouse-pilot', { cache: 'no-store', signal: controller.signal });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || 'Penarikan gagal.');
        if (!stopped) { setSnapshot(body); setError(''); }
      } catch (e) {
        if (!stopped) { setSnapshot(undefined); setError(e instanceof Error ? e.message : 'Penarikan gagal.'); }
      } finally { if (!stopped) timer = setTimeout(load, 5 * 60_000); }
    };
    void load();
    return () => { stopped = true; clearTimeout(timer); controller.abort(); };
  }, [enabled]);
  const source = snapshot?.orders.find(o => o.orderId === selection);
  const result = source && snapshot && matchFinKamiWarehouse(source, rows.map(r => ({
    marketplace: r.marketplace,
    storeId: marketplaceKey(r.marketplace) === marketplaceKey(snapshot.store.marketplace) && r.namaToko.trim().toLowerCase() === alias(snapshot.store.nama) ? snapshot.store.id : '',
    orderId: r.noPesanan, tracking: r.noResi, courier: r.kurir,
  })));
  const order = result?.status === 'matched' ? result.order : undefined;
  const labels = ['Menunggu scan', 'Dipicking', 'QC', 'Packing', 'Selesai simulasi'];
  return <section className="my-3 space-y-2 rounded-xl border p-3">
    <h3 className="font-semibold">Simulasi gudang FinKami · satu toko</h3>
    <p className="text-sm">Simulasi tidak mengubah antrean aktif, stok, atau laporan. FinKami ditarik tiap 5 menit selama panel aktif. Gunakan upload Pesanan Marketplace yang sudah ada untuk resi dan kurir.</p>
    {!enabled && <button className="rounded border px-3 py-1" onClick={() => setEnabled(true)}>Mulai pilot (admin)</button>}
    {error && <p role="alert">{error}</p>}
    {enabled && !error && !snapshot && <p>Menarik pesanan FinKami…</p>}
    {snapshot && <label className="block">Pesanan FinKami · {snapshot.store.nama} · {snapshot.date}
      <select className="ml-2 rounded border" value={selection} onChange={e => { setSelection(e.target.value); setStage(0); setCode(''); setResi(''); setMessage(''); }}>
        <option value="">Pilih satu pesanan</option>
        {snapshot.orders.map(o => <option key={o.orderId} value={o.orderId}>{o.orderId} — {o.status || 'Status kosong'}</option>)}
      </select>
    </label>}
    {selection && snapshot && !source && <p>Pesanan tidak ada di hasil terbaru.</p>}
    {result && result.status !== 'matched' && <p role="status">{({ invalid_identity: 'Identitas pesanan tidak valid.', not_ready: 'FinKami tidak menandai pesanan siap kirim.', invalid_items: 'SKU atau qty FinKami belum lengkap.', missing_shipment: 'Resi dan kurir belum ditemukan untuk toko ini.', shipment_conflict: 'Resi atau kurir bentrok.' })[result.status]}</p>}
    {order && <>
      <p>{order.tracking} · {order.courier}</p>
      <ul>{order.items.map((item, i) => <li key={i}>{item.sku} × {item.qty}</li>)}</ul>
      <p>Status simulasi: <strong>{labels[stage]}</strong></p>
      <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); const next = advancePilot(stage, 'scan', order, code, resi); setStage(next.stage); setMessage(next.error || 'Scan valid.'); }}>
        <label>Nomor pesanan atau resi <input className="rounded border" value={code} onChange={e => setCode(e.target.value)} required /></label>
        <label>Resi pasangan (opsional) <input className="rounded border" value={resi} onChange={e => setResi(e.target.value)} /></label>
        <button className="rounded border px-2" type="submit">Scan</button>
      </form>
      {stage > 0 && stage < 4 && <button className="rounded border px-2" onClick={() => { setStage(advancePilot(stage, 'complete', order).stage); setMessage(''); }}>{['', 'Picking selesai', 'QC lulus', 'Packing selesai'][stage]}</button>}
      {message && <p role="status">{message}</p>}
    </>}
  </section>;
}
