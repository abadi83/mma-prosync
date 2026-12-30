import { NextResponse } from 'next/server';
import { AUTH_COOKIE, verifyAuthToken } from '@/app/lib/authToken';
import { query } from '@/lib/db';
import { escapeLike, saranKodeSku } from '@/app/lib/skuProduksi';

export const dynamic = 'force-dynamic';
const json = (data: any, status = 200) => NextResponse.json(data, { status });

function getPayload(request: Request) {
  const cookieHeader = request.headers.get('cookie') || '';
  const token = cookieHeader.match(new RegExp(`(?:^|;\\s*)${AUTH_COOKIE}=([^;]*)`))?.[1];
  return verifyAuthToken(token);
}

const DEFAULT_TOKO = process.env.DEFAULT_TOKO_ID || 'a0a0a0a0-0000-0000-0000-000000000001';

/**
 * GET /api/sku-master/cek-duplikat?sku=XXX
 *
 * Cek apakah kode SKU sudah dipakai, dan beri saran kode alternatif.
 * Dipakai saat membuat SKU baru (mencegah duplikat & bentrok).
 */
export async function GET(request: Request) {
  try {
    const payload = getPayload(request);
    if (!payload) return json({ error: 'Sesi berakhir. Silakan login ulang.' }, 401);

    const sku = String(new URL(request.url).searchParams.get('sku') || '').trim();
    if (!sku) return json({ error: 'sku wajib diisi.' }, 400);

    const owner = payload.tokoId || DEFAULT_TOKO;

    // 1. Cek persis
    const { rows: persis } = await query(
      'SELECT id, sku, nama FROM sku_master WHERE toko_id = $1 AND UPPER(sku) = UPPER($2) LIMIT 1',
      [owner, sku]
    );

    // 2. Cek kemiripan (awalan sama) untuk saran. Wildcard di input di-escape agar
    //    kode seperti "AB_1" tidak dianggap pola LIKE.
    const awalan = `${escapeLike(sku)}%`;
    const { rows: mirip } = await query(
      `SELECT sku, nama FROM sku_master
        WHERE toko_id = $1 AND UPPER(sku) LIKE UPPER($2) AND UPPER(sku) <> UPPER($3)
        ORDER BY LENGTH(sku) LIMIT 5`,
      [owner, awalan, sku]
    );

    // 3. Saran suffix: suffix lama dibuang dulu supaya tidak menumpuk
    //    (mis. "X-RAKIT" tidak menghasilkan "X-RAKIT-COATING").
    let saran: string[] = [];
    if (persis.length > 0) {
      // Ambil SEMUA calon kandidat, lalu saring yang benar-benar belum dipakai
      // lewat satu query (hindari N query + callback async di fungsi murni).
      const kandidat = saranKodeSku(sku, () => false, 32);
      const { rows: terpakai } = await query(
        'SELECT UPPER(sku) AS sku FROM sku_master WHERE toko_id = $1 AND UPPER(sku) = ANY($2::text[])',
        [owner, kandidat.map(c => c.toUpperCase())]
      );
      const setTerpakai = new Set(terpakai.map(r => String(r.sku || '').toUpperCase()));
      saran = saranKodeSku(sku, (calon) => setTerpakai.has(calon.toUpperCase()));
    }

    return json({
      tersedia: persis.length === 0,
      sku,
      konflik: persis[0] || null,
      mirip: mirip.map(r => ({ sku: r.sku, nama: r.nama || '' })),
      saran,
    });
  } catch (err: any) {
    console.error('GET /api/sku-master/cek-duplikat error:', err?.message);
    return json({ error: 'Gagal memeriksa duplikat SKU' }, 500);
  }
}
