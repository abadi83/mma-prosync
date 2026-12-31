'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import type { Html5Qrcode } from 'html5-qrcode';

export function findScannedCode<T>(items: readonly T[], code: string, key: (item: T) => string) {
  const normalized = code.trim().toLowerCase();
  if (!normalized) return undefined;
  const matches = items.filter(item => key(item).trim().toLowerCase() === normalized);
  return matches.length === 1 ? matches[0] : undefined;
}

export function InventoryScanner({ onScan }: { onScan: (code: string) => string | void }) {
  const id = `inventory-scan-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const callback = useRef(onScan);
  const cleanup = useRef(Promise.resolve());
  useEffect(() => { callback.current = onScan; }, [onScan]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let accepted = false;
    let scanner: Html5Qrcode | undefined;
    const start = async () => {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        throw new Error('Kamera tidak tersedia. Buka aplikasi lewat HTTPS di browser yang mendukung kamera.');
      }
      const { Html5Qrcode } = await import('html5-qrcode');
      if (cancelled) return;
      scanner = new Html5Qrcode(id);
      await scanner.start({ facingMode: 'environment' }, { fps: 10 }, text => {
        const code = text.trim();
        if (!code || cancelled || accepted) return;
        accepted = true;
        setError(callback.current(code) || '');
        setOpen(false);
      }, () => {});
    };
    const pending = cleanup.current.then(() => { if (!cancelled) return start(); }).catch(err => {
      if (cancelled) return;
      const detail = String(err);
      setError(!window.isSecureContext || !navigator.mediaDevices?.getUserMedia
        ? 'Kamera tidak tersedia. Buka aplikasi lewat HTTPS di browser yang mendukung kamera.'
        : /denied|notallowed|permission/i.test(detail)
          ? 'Izin kamera ditolak. Izinkan kamera di pengaturan situs lalu coba lagi.'
          : 'Kamera gagal dibuka. Pastikan kamera tersedia dan tidak dipakai aplikasi lain.');
      setOpen(false);
    });
    return () => {
      cancelled = true;
      cleanup.current = pending.then(async () => {
        if (!scanner) return;
        if (scanner.isScanning) await scanner.stop();
        scanner.clear();
      }).catch(() => {});
    };
  }, [id, open]);

  return (
    <div className="w-full sm:w-auto">
      <button type="button" aria-expanded={open} onClick={() => { setError(''); setOpen(!open); }} className="rounded-xl bg-brand-500 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-700">
        {open ? 'Tutup Kamera' : '📷 Scan Barcode / QR'}
      </button>
      <div id={id} hidden={!open} className="mt-2 w-full min-w-[220px] max-w-sm overflow-hidden rounded-xl bg-slate-900 [&_video]:!w-full" />
      {error && <p role="alert" className="mt-1 text-sm text-red-600">{error}</p>}
    </div>
  );
}
