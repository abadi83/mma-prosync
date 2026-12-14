'use client';
import React, { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import type { ErpStore } from '@/app/lib/finKamiStores';
import { parseShipmentUpload } from '@/app/lib/finKamiShipmentUpload';

export function FinKamiShipmentUpload() {
  const [stores, setStores] = useState<ErpStore[]>([]);
  const [id, setId] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch('/api/marketplace-toko').then(async r => {
      if (!r.ok) throw new Error();
      setStores(await r.json());
    }).catch(() => setMessage('Master Toko tidak dapat dimuat.'));
  }, []);
  return <section className="mb-4 space-y-2 rounded-xl border p-4">
    <h2 className="font-semibold">Upload Pelengkap FinKami</h2>
    <p className="text-sm">Khusus simulasi gudang. Pelengkap dapat dibuka dari jendela lain dengan akun admin yang sama. File hanya melengkapi resi dan kurir, tidak menambah pesanan. Upload baru mengganti pelengkap sebelumnya untuk toko yang sama.</p>
    <label>Master Toko <select value={id} disabled={busy} onChange={e => setId(e.target.value)}>
      <option value="">Pilih toko</option>
      {stores.map(s => <option value={s.id} key={s.id}>{s.marketplace} · {s.nama}</option>)}
    </select></label>
    <label className="block">File Marketplace <input type="file" accept=".xlsx,.xls" disabled={!id || busy} onChange={async e => {
      const file = e.currentTarget.files?.[0];
      e.currentTarget.value = '';
      const store = stores.find(s => s.id === id);
      if (!file || !store) return;
      setBusy(true);
      try {
        const wb = XLSX.read(await file.arrayBuffer());
        const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1 });
        const batch = parseShipmentUpload(rows, store);
        const res = await fetch("/api/finkami/warehouse-shipments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ storeId: store.id, rows: batch }) });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || "Upload gagal.");
        setMessage(`${body.count} baris pelengkap disimpan di server.`);
      } catch (error) { setMessage(error instanceof Error ? error.message : 'Upload gagal.'); }
      finally { setBusy(false); }
    }} /></label>
    {message && <p role="status">{message}</p>}
  </section>;
}
