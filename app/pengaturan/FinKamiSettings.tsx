'use client';

import { useState, type FormEvent } from 'react';

import { FinKamiMappings } from './FinKamiMappings';
import { FinKamiScheduledPreview } from './FinKamiScheduledPreview';

export function FinKamiSettings() {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string }>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const token = new FormData(form).get('token');
    form.reset();
    setBusy(true);
    setFeedback(undefined);
    try {
      const res = await fetch('/api/finkami/settings', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }),
      });
      const body = await res.json();
      setFeedback({ ok: res.ok, message: body.message || 'Tidak bisa menyimpan kunci. Pastikan sesi admin masih aktif.' });
    } catch {
      setFeedback({ ok: false, message: 'Tidak bisa menghubungi server. Coba lagi.' });
    } finally { setBusy(false); }
  }

  return (
    <>
    <form onSubmit={submit} className="flex flex-col gap-3">
      <h2 className="text-lg font-bold text-slate-800">Integrasi FinKami</h2>
      <p className="text-sm text-slate-600">Gunakan kunci Baca saja untuk Shopee / Mitra Mulia Abadi. Kunci lama hanya diganti setelah tes berhasil. Pengaturan ini tidak mengimpor pesanan.</p>
      <label className="flex flex-col gap-1 text-sm font-semibold">Kunci API FinKami
        <input type="password" name="token" autoComplete="off" spellCheck={false} required maxLength={508} disabled={busy} className="rounded-xl border px-3 py-2" />
      </label>
      <button type="submit" disabled={busy} className="self-start rounded-xl bg-brand-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Menguji…' : 'Uji & Simpan'}</button>
      {feedback && <p role={feedback.ok ? 'status' : 'alert'} className={feedback.ok ? 'text-emerald-700' : 'text-red-700'}>{feedback.message}</p>}
    </form>
    <FinKamiScheduledPreview />
    <FinKamiMappings />
    </>
  );
}
