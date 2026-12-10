import { NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIE, verifyAuthToken } from '@/app/lib/authToken';
import { pilot, readFinKamiPages } from '@/app/lib/finKamiPreview';
import { getFinKamiKey } from '@/lib/finKamiSecret';

export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
import { getStoreMapping, validStoreId } from '@/lib/finKamiStores';
import { resolveStoreMapping } from '@/app/lib/finKamiStores';
import { getMarketplaceToko } from '@/app/services/marketplaceTokoService';
let running = false;

export async function GET(request: NextRequest) {
  const user = verifyAuthToken(request.cookies.get(AUTH_COOKIE)?.value);
  if (!user) return json({ error: 'Silakan login kembali.' }, 401);
  if (user.role !== 'admin' && !user.roles?.includes('admin')) return json({ error: 'Pengambilan langsung hanya tersedia untuk admin ERP.' }, 403);
  let key: string | undefined;
  try { key = await getFinKamiKey(); }
  catch { return json({ error: 'Konfigurasi kunci FinKami tidak bisa dibaca.' }, 503); }
  if (!key) return json({ error: 'Kunci baca-saja FinKami belum dikonfigurasi di server.' }, 503);
  const date = request.nextUrl.searchParams.get('date') ?? '';
  const time = Date.parse(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date) {
    return json({ error: 'Pilih Tanggal Dilepas yang valid.' }, 400);
  }
  if (running) return json({ error: 'Penarikan FinKami sedang berjalan. Coba lagi nanti.' }, 429);
  running = true;
  try {
    const id = request.nextUrl.searchParams.get('storeId') ?? pilot.id;
    if (!validStoreId(id)) return json({ error: 'ID toko tidak valid.' }, 400);
    const mapping = await getStoreMapping(id);
    const target = mapping ? resolveStoreMapping(mapping, await getMarketplaceToko()) : undefined;
    if ((mapping && !target) || (!mapping && id !== pilot.id)) return json({ error: 'Petakan toko ini di Pengaturan terlebih dahulu.' }, 422);
    const expected = target ? { id, marketplace: target.marketplace, toko: target.nama } : pilot;
    const base = `https://api.finkami.com/stores/${id}/orders`;
    const signal = AbortSignal.timeout(25_000);
    const read = async (url: string) => {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${key}` }, cache: 'no-store', redirect: 'error', signal });
      if (res.status === 429) throw new Error('FinKami membatasi permintaan. Tunggu sebelum mencoba lagi.');
      if (res.status === 401 || res.status === 403) throw new Error('FinKami menolak akses. Periksa kunci baca-saja dan akses tokonya.');
      if (!res.ok) throw new Error(`FinKami tidak dapat memuat data (HTTP ${res.status}).`);
      return res.json();
    }
    const params = new URLSearchParams({ from: date, to: date, date_basis: 'payout_date', per_page: '50', page: '1' });
    const first = await read(`${base}?${params}`);
    const pg = first?.data?.pagination;
    if (pg?.total_rows === 0 && pg.total_pages === 0) pg.total_pages = 1;
    if (!Number.isInteger(pg?.total_pages) || pg.total_pages < 1 || pg.total_pages > 10 || pg.total_rows > 500) {
      return json({ error: 'Paginasi FinKami tidak valid atau melebihi batas 500 baris.' }, 422);
    }
    const pages = [first];
    for (let page = 2; page <= pg.total_pages; page++) {
      params.set('page', String(page));
      pages.push(await read(`${base}?${params}`));
    }
    const batch = readFinKamiPages(pages.map(page => JSON.stringify(page)), expected);
    if (batch.from !== date || batch.to !== date) return json({ error: 'Periode respons FinKami tidak sesuai.' }, 502);
    // Batasi jumlah detail per klik; sisanya tetap ditandai HPP belum lengkap.
    for (const order of batch.orders.filter(o => typeof o.moreItems === 'number' && o.moreItems > 0).slice(0, 10)) {
      const result = await read(`${base}/${encodeURIComponent(order.id)}`);
      const data = result?.data;
      if (data?.store?.id !== id || !Array.isArray(data.rows)) continue;
      const rows = data.rows.filter((r: Record<string, unknown>) => r?.row_type === 'order' && r.order_id === order.id && r.order_date === order.orderDate && r.payout_date === order.date && r.estimated === false);
      if (rows.length === 1 && rows[0].more_items === 0 && Array.isArray(rows[0].items)) {
        order.items = rows[0].items;
        order.moreItems = 0;
      }
    }
    return json({ ...batch, target: expected });
  } catch (error) {
    const message = error instanceof Error && /^(FinKami |Gunakan respons|Pilih semua halaman|Respons FinKami|Ada pesanan|Ada nomor)/.test(error.message)
      ? error.message : 'Tidak bisa membaca data FinKami. Coba lagi nanti.';
    return json({ error: message }, 502);
  } finally {
    running = false;
  }
}
