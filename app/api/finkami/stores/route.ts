import { NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIE, verifyAuthToken } from '@/app/lib/authToken';
import { marketplaceKey, resolveStoreMapping } from '@/app/lib/finKamiStores';
import { getMarketplaceToko } from '@/app/services/marketplaceTokoService';
import { getFinKamiKey } from '@/lib/finKamiSecret';
import { getStoreMapping, listFinKamiStores, saveStoreMapping, validStoreId } from '@/lib/finKamiStores';

export const dynamic = 'force-dynamic';
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const admin = (req: NextRequest) => {
  const user = verifyAuthToken(req.cookies.get(AUTH_COOKIE)?.value);
  return user?.role === 'admin' || user?.roles?.includes('admin');
};

export async function GET(req: NextRequest) {
  if (!admin(req)) return json({ error: 'Khusus admin ERP.' }, 403);
  try {
    const key = await getFinKamiKey();
    if (!key) return json({ error: 'Pasang kunci FinKami terlebih dahulu.' }, 503);
    const [sources, master] = await Promise.all([listFinKamiStores(key), getMarketplaceToko()]);
    const stores = await Promise.all(sources.map(async source => {
      const mapping = await getStoreMapping(source.id);
      const target = mapping && mapping.marketplace === marketplaceKey(source.marketplace) ? resolveStoreMapping(mapping, master) : undefined;
      return { ...source, target: target ?? null };
    }));
    return json({ stores, master });
  } catch { return json({ error: 'Gagal memuat daftar toko FinKami atau Master Toko ERP.' }, 502); }
}

export async function POST(req: NextRequest) {
  if (!admin(req)) return json({ error: 'Khusus admin ERP.' }, 403);
  const host = req.headers.get('host');
  const origin = req.headers.get('origin');
  if (!host || (origin !== `https://${host}` && !(/^localhost(?::\d+)?$/.test(host) && origin === `http://${host}`))) return json({ error: 'Asal permintaan tidak valid.' }, 403);
  const body = await req.json().catch(() => null);
  if (!validStoreId(body?.sourceId) || !validStoreId(body?.targetId)) return json({ error: 'Pilih toko FinKami dan toko ERP.' }, 400);
  try {
    const key = await getFinKamiKey();
    if (!key) return json({ error: 'Pasang kunci FinKami terlebih dahulu.' }, 503);
    const [sources, master] = await Promise.all([listFinKamiStores(key), getMarketplaceToko()]);
    const source = sources.find(s => s.id === body.sourceId);
    const market = marketplaceKey(source?.marketplace ?? '');
    const mapping = { sourceId: body.sourceId, targetId: body.targetId, marketplace: market };
    if (!market || market === 'manual' || !resolveStoreMapping(mapping, master)) return json({ error: 'Toko tidak tersedia atau marketplace berbeda.' }, 422);
    await saveStoreMapping(mapping);
    return json({ success: true });
  } catch { return json({ error: 'Gagal menyimpan pemetaan toko.' }, 502); }
}
