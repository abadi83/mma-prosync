'use client';
import React, { useEffect, useState } from 'react';
import type { estimateWarehouse } from '@/app/lib/finKamiWarehouseEstimate';
type Data = { estimate: ReturnType<typeof estimateWarehouse>; stores: { storeId: string; name: string; marketplace: string; incomplete: boolean }[]; incomplete: boolean };
const rupiah = (n: number) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n);

export function FinKamiEstimate({ warehouse = false }: { warehouse?: boolean }) {
  const [data, setData] = useState<Data>();
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const res = await fetch('/api/finkami/warehouse-summary?detail=1', { cache: 'no-store', signal: controller.signal });
        if (!res.ok) throw new Error();
        setData(await res.json()); setError(false);
      } catch { if (!controller.signal.aborted) { setData(undefined); setError(true); } }
    };
    void load();
    const timer = setInterval(load, 60_000);
    return () => { controller.abort(); clearInterval(timer); };
  }, []);
  const orders = data?.estimate.flatMap(s => s.orders) ?? [];
  const priced = orders.filter(o => o.total !== null);
  const missing = orders.filter(o => o.ready && o.total === null).length;
  const review = orders.filter(o => o.status === 'Perlu ditinjau (data FinKami berbeda)').length;
  const partial = data?.incomplete || data?.stores.some(s => s.incomplete) || missing > 0 || review > 0;
  return <section className="space-y-2 rounded-xl border bg-white p-4">
    <h2 className="font-semibold">{warehouse ? 'Rincian pesanan FinKami' : 'Potensi Penjualan Kotor · FinKami'}</h2>
    <p className="text-sm">Hari ini dan dua hari sebelumnya (WIB). Estimasi pesanan Perlu Dikirim memakai harga jual Master SKU, bukan harga transaksi, dana cair, atau laba.</p>
    {error ? <p>Data tidak tersedia.</p> : !data ? <p>Memuat…</p> : <>
      {!warehouse && <p className="text-lg font-semibold">{partial ? 'Subtotal terhitung: ' : ''}{priced.length ? rupiah(priced.reduce((n, o) => n + (o.total ?? 0), 0)) : '—'}</p>}
      <p className="text-sm">{priced.length} pesanan terhitung · {missing} belum dapat dihitung · {review} perlu ditinjau{partial ? ' · Cakupan belum lengkap' : ''}.</p>
      {data.stores.map(store => {
        const group = data.estimate.find(s => s.storeId === store.storeId);
        return <details key={store.storeId} className="rounded border p-2">
          <summary className="cursor-pointer">{store.marketplace} · {store.name} · {group ? `${group.orders.length} pesanan` : 'Data belum lengkap atau tidak segar'}</summary>
          {group?.orders.map(order => <details key={order.orderId} className="border-t p-2">
            <summary className="cursor-pointer">{order.orderId} · {order.status || 'Status kosong'} · {order.total !== null ? rupiah(order.total) : order.ready ? 'Belum dapat dihitung' : 'Tidak masuk estimasi'}</summary>
            {!order.items.length && <p>Rincian item tidak tersedia.</p>}
            <ul>{order.items.map((item, i) => <li key={i}>{item.sku || 'SKU kosong'} × {item.qty} · {item.price === null ? 'Harga tidak tersedia' : `${rupiah(item.price)}/unit`}</li>)}</ul>
          </details>)}
        </details>;
      })}
    </>}
  </section>;
}
