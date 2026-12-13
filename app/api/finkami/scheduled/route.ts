import { NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIE, verifyAuthToken } from '@/app/lib/authToken';
import { readScheduledPreview, yesterdayWib } from '@/lib/finKamiScheduled';

export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET(req: NextRequest) {
  const user = verifyAuthToken(req.cookies.get(AUTH_COOKIE)?.value);
  if (!user || (user.role !== 'admin' && !user.roles?.includes('admin'))) return json({ error: 'Khusus admin ERP.' }, 403);
  try { return json({ preview: await readScheduledPreview(), expectedDate: yesterdayWib() }); }
  catch { return json({ error: 'Preview terjadwal tidak bisa dibaca.' }, 503); }
}
