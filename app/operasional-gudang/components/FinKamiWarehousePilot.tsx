'use client';

import React, { useEffect, useState } from 'react';
import type { ErpStore } from '@/app/lib/finKamiStores';
import { matchFinKamiWarehouse, reconcileFinKamiWarehouse } from '@/app/lib/finKamiWarehouseMatch';
import { advancePilot } from '@/app/lib/finKamiPilotStage';

type Snapshot = { date: string; syncedAt: string; stale: boolean; store: ErpStore; shipments: Parameters<typeof matchFinKamiWarehouse>[1]; orders: Parameters<typeof matchFinKamiWarehouse>[0][] };
export function FinKamiWarehousePilot() {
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
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const reconciliation = React.useMemo(() => snapshot && reconcileFinKamiWarehouse(snapshot.orders, snapshot.shipments, true), [snapshot]);
  const source = reconciliation?.rows.find(row => row.order.orderId === selection);
  const result = source?.result;
  const selectOrder = (id: string) => { setSelection(id); setStage(0); setCode(''); setResi(''); setMessage(''); };
  const reason = { matched: 'Siap simulasi', invalid_identity: 'Identitas tidak valid', not_ready: 'Belum siap kirim', invalid_items: 'SKU atau qty belum lengkap', missing_shipment: 'Resi atau kurir belum lengkap', shipment_conflict: 'Resi atau kurir bentrok' };
  const includesSearch = (id: string) => id.toLowerCase().includes(search.trim().toLowerCase());
  const order = !snapshot?.stale && result?.status === 'matched' ? result.order : undefined;
  const labels = ['Menunggu scan', 'Dipicking', 'QC', 'Packing', 'Selesai simulasi'];
  return <section className="my-3 space-y-2 rounded-xl border p-3">
    <h3 className="font-semibold">Simulasi gudang FinKami · satu toko</h3>
    <p className="text-sm">Simulasi tidak mengubah antrean aktif, stok, atau laporan. Panel membaca hasil sinkronisasi server. Untuk resi dan kurir, gunakan Upload Pelengkap FinKami di Data Entry dengan akun admin yang sama.</p>
    {!enabled && <button className="rounded border px-3 py-1" onClick={() => setEnabled(true)}>Mulai pilot (admin)</button>}
    {error && <p role="alert">{error}</p>}
    {enabled && !error && !snapshot && <p>Menarik pesanan FinKami…</p>}
    {snapshot && reconciliation && <div className="space-y-2">
      <p>Sinkron terakhir: {new Date(snapshot.syncedAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB</p>
      {snapshot.stale && <p role="alert">Data terakhir tidak segar. Simulasi scan dinonaktifkan.</p>}
      <h4 className="font-semibold">Rekonsiliasi pesanan · {snapshot.store.nama} · {snapshot.date}</h4>
      <p className="text-sm">FinKami: {snapshot.orders.length} · Nomor cocok: {reconciliation.matchedNumbers} · Hanya FinKami: {snapshot.orders.length - reconciliation.matchedNumbers} · Hanya file: {reconciliation.fileOnly.length} · Siap simulasi: {reconciliation.ready}</p>
      <div className="flex flex-wrap gap-2">
        <label>Cari nomor pesanan <input className="rounded border px-2" value={search} onChange={e => setSearch(e.target.value)} /></label>
        <label>Filter <select className="rounded border" value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="all">Semua pesanan FinKami</option><option value="matched">Nomor cocok</option><option value="missing">Hanya FinKami</option><option value="file">Hanya file</option>
        </select></label>
      </div>
      {filter === 'file' ? <div className="max-h-96 overflow-auto rounded border p-2">
        <p className="text-sm">Nomor di file yang tidak ada dalam hasil FinKami untuk tanggal ini. File bisa mencakup tanggal lain.</p>
        <ul>{reconciliation.fileOnly.filter(includesSearch).map(id => <li key={id}>{id}</li>)}</ul>
        {!reconciliation.fileOnly.some(includesSearch) && <p>Tidak ada nomor yang sesuai.</p>}
      </div> : <div className="max-h-96 overflow-auto rounded border">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 bg-slate-100"><tr>{['Nomor pesanan', 'Status FinKami', 'Pencocokan', 'Kelayakan', 'Simulasi'].map(h => <th key={h} scope="col" className="p-2">{h}</th>)}</tr></thead>
          <tbody>{reconciliation.rows.filter(row => includesSearch(row.order.orderId) && (filter === 'all' || row.inFile === (filter === 'matched'))).map(({ order, inFile, result }) => <tr key={order.orderId} className="border-t">
            <td className="p-2 font-mono">{order.orderId}</td><td className="p-2">{order.status || 'Status kosong'}</td>
            <td className="p-2">{inFile ? 'Nomor cocok' : 'Tidak ada di pelengkap'}</td><td className="p-2">{reason[result.status]}</td>
            <td className="p-2">{!snapshot.stale && result.status === 'matched' && <button type="button" className="rounded border px-2" onClick={() => selectOrder(order.orderId)}>{selection === order.orderId ? 'Dipilih' : 'Pilih'}</button>}</td>
          </tr>)}</tbody>
        </table>
        {!reconciliation.rows.some(row => includesSearch(row.order.orderId) && (filter === 'all' || row.inFile === (filter === 'matched'))) && <p className="p-2">Tidak ada pesanan yang sesuai.</p>}
      </div>}
    </div>}
    {selection && snapshot && !source && <p>Pesanan tidak ada di hasil terbaru.</p>}
    {result && result.status !== 'matched' && <p role="status">{({ invalid_identity: 'Identitas pesanan tidak valid.', not_ready: 'FinKami tidak menandai pesanan siap kirim.', invalid_items: 'SKU atau qty FinKami belum lengkap.', missing_shipment: 'Resi dan kurir belum ditemukan untuk toko ini.', shipment_conflict: 'Resi atau kurir bentrok.' })[result.status]}</p>}
    {order && <>
      <p>{order.tracking || 'Belum ada resi'} · {order.courier}</p>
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
