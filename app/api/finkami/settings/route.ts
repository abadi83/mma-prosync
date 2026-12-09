import { NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIE, verifyAuthToken } from '@/app/lib/authToken';
import { pilot } from '@/app/lib/finKamiPreview';
import { saveFinKamiKey } from '@/lib/finKamiSecret';

const reply = (message: string, status = 200) => NextResponse.json({ message }, { status, headers: { 'Cache-Control': 'no-store' } });
let running = false;

export async function POST(request: NextRequest) {
  const user = verifyAuthToken(request.cookies.get(AUTH_COOKIE)?.value);
  if (!user) return reply('Silakan login kembali.', 401);
  if (user.role !== 'admin' && !user.roles?.includes('admin')) return reply('Khusus admin ERP.', 403);
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  if (!origin || !host || ![ `https://${host}`, ...(/^localhost(?::\d+)?$/.test(host) ? [`http://${host}`] : []) ].includes(origin)) return reply('Asal permintaan tidak valid.', 403);
  const body = await request.json().catch(() => null);
  const token = typeof body?.token === 'string' ? body.token.trim() : '';
  if (!/^fk_live_[A-Za-z0-9_-]{10,500}$/.test(token)) return reply('Masukkan kunci FinKami lengkap, tanpa Bearer.', 400);
  if (running) return reply('Pengujian sedang berjalan.', 429);
  running = true;
  try {
    const response = await fetch('https://api.finkami.com/stores', { headers: { Authorization: `Bearer ${token}` }, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10_000) });
    if (!response.ok) return reply(`FinKami menolak tes koneksi (HTTP ${response.status}). Kunci lama tidak diubah.`, 422);
    const result = await response.json();
    if (!Array.isArray(result?.data) || !result.data.some((store: { id?: string; marketplace?: string } | null) => store?.id === pilot.id && store.marketplace === 'shopee')) {
      return reply('Toko Shopee / Mitra Mulia Abadi tidak dapat diakses. Kunci lama tidak diubah.', 422);
    }
    await saveFinKamiKey(token);
    return reply('Koneksi berhasil. Kunci tersimpan dan bisa langsung digunakan.');
  } catch {
    return reply('Tidak bisa menguji atau menyimpan kunci. Kunci lama tidak diubah.', 502);
  } finally { running = false; }
}
