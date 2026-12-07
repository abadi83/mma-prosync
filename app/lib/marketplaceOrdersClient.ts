'use client';

export async function saveMarketplaceOrders(orders: unknown[]): Promise<{ inserted: number; updated: number; moved: number }> {
  const res = await fetch('/api/marketplace-orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orders }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const result = await res.json();
  const { inserted, updated, moved } = result ?? {};
  if (result?.success !== true || ![inserted, updated, moved].every(n => Number.isInteger(n) && n >= 0) || inserted + updated + moved !== orders.length) {
    throw new Error('Konfirmasi penyimpanan tidak valid');
  }
  // Cache hanya untuk fallback baca, bukan bukti bahwa upload tersimpan.
  try { localStorage.setItem('mma_marketplace_orders', JSON.stringify(orders.slice(0, 50))); } catch {}
  return { inserted, updated, moved };
}


/**
 * Baca order marketplace: PostgreSQL (API) dulu, fallback localStorage.
 * Sekali jalan: kalau DB masih kosong, BACKFILL data lama dari localStorage
 * (migrasi dari sistem lama) supaya data tidak "hilang".
 */
export async function fetchMarketplaceOrders(limit = 0): Promise<any[]> {
  try {
    const q = limit > 0 ? `?t=${Date.now()}&limit=${limit}` : `?t=${Date.now()}`;
    const res = await fetch(`/api/marketplace-orders${q}`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        // Backfill hanya kalau tidak dibatasi limit (cek kelengkapan data lama)
        if (limit <= 0) {
          try {
            const local = JSON.parse(localStorage.getItem('mma_marketplace_orders') || '[]');
            if (Array.isArray(local) && local.length > data.length) {
              await fetch('/api/marketplace-orders', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ orders: local }),
              });
              const res2 = await fetch(`/api/marketplace-orders?t=${Date.now()}`);
              if (res2.ok) {
                const d2 = await res2.json();
                if (Array.isArray(d2) && d2.length >= local.length) return d2;
              }
            }
          } catch {}
        }
        return data;
      }
    }
  } catch {}

  // Fallback offline: cache lokal
  try {
    const stored = localStorage.getItem('mma_marketplace_orders');
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

/** Daftar order terfilter di SERVER (marketplace/toko/rentang tanggal/no pesanan) — biar filter bulan/tahun bisa tampil walau data lama di luar 300 terbaru. */
export async function fetchMarketplaceOrdersFiltered(params: { marketplace?: string; toko?: string; dari?: string; sampai?: string; cari?: string; limit?: number }): Promise<any[]> {
  try {
    const q = new URLSearchParams();
    q.set('t', String(Date.now()));
    if (params.marketplace) q.set('marketplace', params.marketplace);
    if (params.toko) q.set('toko', params.toko);
    if (params.dari) q.set('dari', params.dari);
    if (params.sampai) q.set('sampai', params.sampai);
    if (params.cari) q.set('cari', params.cari);
    q.set('limit', String(params.limit || 500));
    const res = await fetch(`/api/marketplace-orders?${q.toString()}`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) return data;
    }
  } catch {}
  return [];
}

/** Ringkasan agregat per (marketplace, toko, tanggal) — jauh lebih kecil dari daftar penuh. */
export async function fetchMpSummary(): Promise<any[]> {
  try {
    const res = await fetch(`/api/marketplace-orders?view=summary&t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch { return []; }
}

/** Daftar ringan no_resi + tanggal — untuk pencocokan saldo ke operasional. */
export async function fetchMpResi(): Promise<{ noResi: string; tanggal: string }[]> {
  try {
    const res = await fetch(`/api/marketplace-orders?view=resi&t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch { return []; }
}
