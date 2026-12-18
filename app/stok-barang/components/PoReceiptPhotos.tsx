'use client';
import React, { useState } from 'react';

type Photo = { id: string; actor: string; createdAt: string };
export function PoReceiptPhotos({ po, sku }: { po: string; sku: string }) {
  const [open, setOpen] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const url = `/api/po-receipt-photos?${new URLSearchParams({ po, sku })}`;
  async function load() {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error('Foto tidak dapat dimuat.');
    setPhotos(await res.json());
  }
  async function upload(file?: File) {
    if (!file) return;
    setBusy(true); setError('');
    const objectUrl = URL.createObjectURL(file);
    try {
      if (!file.type.startsWith('image/') || file.size > 15_000_000) throw new Error('Pilih gambar maksimal 15 MB.');
      const image = new Image(); image.src = objectUrl; await image.decode();
      const ratio = Math.min(1, 1280 / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(image.width * ratio)); canvas.height = Math.max(1, Math.round(image.height * ratio));
      const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Browser tidak mendukung pemrosesan foto.');
      ctx.fillStyle = 'white'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const res = await fetch('/api/po-receipt-photos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ po, sku, image: canvas.toDataURL('image/jpeg', 0.75) }) });
      const body = await res.json(); if (!res.ok) throw new Error(body.error || 'Upload gagal.');
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Foto gagal diproses.'); }
    finally { URL.revokeObjectURL(objectUrl); setBusy(false); }
  }
  return <div className="text-xs" onClick={e => e.stopPropagation()}>
    <button type="button" className="rounded border px-2 py-1" onClick={() => { setOpen(!open); if (!open) void load().catch(e => setError(e.message)); }}>Foto bukti (opsional)</button>
    {open && <div className="my-2 space-y-2 rounded border bg-white p-3">
      <p>{po} · {sku} — upload foto tidak mengubah stok atau konfirmasi.</p>
      <label className="block">Ambil foto <input disabled={busy} type="file" accept="image/*" capture="environment" onChange={e => { void upload(e.target.files?.[0]); e.target.value = ''; }} /></label>
      <label className="block">Upload dari perangkat <input disabled={busy} type="file" accept="image/*" onChange={e => { void upload(e.target.files?.[0]); e.target.value = ''; }} /></label>
      {busy && <p>Menyimpan foto…</p>}{error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">{photos.map(photo => <a key={photo.id} href={`/api/po-receipt-photos?id=${photo.id}`} target="_blank" rel="noopener noreferrer" className="max-w-40">
        <img src={`/api/po-receipt-photos?id=${photo.id}`} alt={`Bukti penerimaan ${sku}`} className="h-24 w-32 rounded object-cover" />
        <span>{photo.actor} · {new Date(photo.createdAt).toLocaleString('id-ID')}</span>
      </a>)}</div>
      {!busy && !photos.length && <p>Belum ada foto tersimpan.</p>}
    </div>}
  </div>;
}
