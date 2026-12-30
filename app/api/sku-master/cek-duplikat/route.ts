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
 * GET /api/sku-master/cek-duplikat?sku=XXX[&abaikan=<uuid>]
 *
 * Cek apakah kode SKU sudah dipakai, dan beri saran kode alternatif.
 * `abaikan` = id SKU yang sedang diubah: kode milik SKU itu sendiri tidak
 * dianggap bentrok, sehingga mode ubah SKU Produksi bisa memakai kode yang sama.
 */
export async function GET(request: Request) {
  try {
    const payload = getPayload(request);
    if (!payload) return json({ error: 'Sesi berakhir. Silakan login ulang.' }, 401);

    const { searchParams } = new URL(request.url);
    const sku = String(searchParams.get('sku') || '').trim();
    if (!sku) return json({ error: 'sku wajib diisi.' }, 400);
    const abaikanId = String(searchParams.get('abaikan') || '').trim();

    const owner = payload.tokoId || DEFAULT_TOKO;

    // 1. Cek persis (kecuali SKU yang sedang diubah). `abaikan` hanya dipakai bila
    //    berupa UUID — nilai lain diabaikan agar query tidak error cast.
    const abaikanUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(abaikanId)
      ? abaikanId
      : null;
    const { rows: persis } = await query(
      `SELECT id, sku, nama FROM sku_master
        WHERE toko_id = $1 AND UPPER(sku) = UPPER($2) AND ($3::uuid IS NULL OR id <> $3::uuid)
        LIMIT 1`,
      [owner, sku, abaikanUuid]
    );

    // 2. Cek kemiripan (awalan sama) untuk saran. Wildcard di input di-escape agar
    //    kode seperti "AB_1" tidak dianggap pola LIKE.
    const awalan = `${escapeLike(sku)}%`;
    const { rows: mirip } = await query(
      `SELECT sku, nama FROM sku_master
        WHERE toko_id = $1 AND UPPER(sku) LIKE UPPER($2) AND UPPER(sku) <> UPPER($3)
          AND ($4::uuid IS NULL OR id <> $4::uuid)
        ORDER BY LENGTH(sku) LIMIT 5`,
      [owner, awalan, sku, abaikanUuid]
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
