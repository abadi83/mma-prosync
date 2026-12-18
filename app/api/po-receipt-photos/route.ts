import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { AUTH_COOKIE, verifyAuthToken } from '@/app/lib/authToken';
import { canAccessPath } from '@/app/lib/accessControl';
import { query } from '@/lib/db';

export const dynamic = 'force-dynamic';
const dir = () => join(homedir(), '.mma-prosync-receipts');
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim() && v.length <= 160;
async function handle(req: NextRequest) {
  const user = verifyAuthToken(req.cookies.get(AUTH_COOKIE)?.value);
  if (!user?.tokoId || !canAccessPath(user.roles ?? [], '/stok-barang')) return json({ error: 'Akses Stok Barang diperlukan.' }, 403);
  try {
    const id = req.nextUrl.searchParams.get('id');
    if (req.method === 'GET' && id) {
      if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) return json({ error: 'ID tidak valid.' }, 400);
      const { rows } = await query('SELECT id FROM po_receipt_photos WHERE id=$1 AND toko_id=$2', [id, user.tokoId]);
      if (!rows.length) return json({ error: 'Foto tidak ditemukan.' }, 404);
      return new NextResponse(new Uint8Array(await readFile(join(dir(), id + '.jpg'))), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline; filename="receipt.jpg"' } });
    }
    if (req.method === 'GET') {
      const po = req.nextUrl.searchParams.get('po'), sku = req.nextUrl.searchParams.get('sku');
      if (!text(po) || !text(sku)) return json({ error: 'PO dan SKU wajib diisi.' }, 400);
      const { rows } = await query('SELECT id, actor, created_at AS "createdAt" FROM po_receipt_photos WHERE toko_id=$1 AND no_po=$2 AND sku=$3 ORDER BY created_at DESC', [user.tokoId, po.trim(), sku.trim()]);
      return json(rows);
    }
    const host = req.headers.get('host'), origin = req.headers.get('origin');
    if (!host || (origin !== `https://${host}` && !(/^localhost(?::\d+)?$/.test(host) && origin === `http://${host}`))) return json({ error: 'Asal permintaan tidak valid.' }, 403);
    if (Number(req.headers.get('content-length')) > 1_500_000) return json({ error: 'Foto terlalu besar.' }, 413);
    const body = await req.json();
    if (!text(body.po) || !text(body.sku) || typeof body.image !== 'string' || body.image.length > 1_400_000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(body.image)) return json({ error: 'Foto JPEG, PO, dan SKU valid diperlukan.' }, 400);
    const buffer = Buffer.from(body.image.split(',')[1], 'base64');
    if (buffer.length < 4 || buffer[0] !== 255 || buffer[1] !== 216 || buffer[buffer.length - 2] !== 255 || buffer[buffer.length - 1] !== 217) return json({ error: 'Format foto tidak valid.' }, 400);
    const photoId = randomUUID();
    await mkdir(dir(), { recursive: true, mode: 0o700 });
    const file = join(dir(), photoId + '.jpg');
    await writeFile(file, buffer, { flag: 'wx', mode: 0o600 });
    try {
      await query('INSERT INTO po_receipt_photos(id,toko_id,no_po,sku,actor) VALUES($1,$2,$3,$4,$5)', [photoId, user.tokoId, body.po.trim(), body.sku.trim(), user.name || user.sub]);
    } catch (e) { await unlink(file).catch(() => {}); throw e; }
    return json({ id: photoId }, 201);
  } catch { return json({ error: 'Foto tidak dapat diproses. Coba lagi.' }, 503); }
}
export const GET = handle;
export const POST = handle;
