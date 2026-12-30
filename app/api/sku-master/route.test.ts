import { describe, it, expect, beforeEach, vi } from 'vitest';
import { signAuthToken } from '@/app/lib/authToken';

/**
 * Uji nyata route + service SKU Master (DB di-mock) untuk memastikan mode ubah
 * SKU Produksi benar-benar memakai toko sesi, bukan DEFAULT_TOKO.
 *
 * Regresi: `updateSku` dulu dipanggil tanpa toko sesi sehingga SKU milik toko
 * lain selalu "tidak ditemukan" (404) — Edit SKU existing tidak pernah tersimpan.
 */

const TOKO_SESI = 'b1b1b1b1-1111-1111-1111-111111111111';
const SKU_ID = 'c2c2c2c2-2222-2222-2222-222222222222';

/** Query palsu: hanya peduli parameter toko pada UPDATE / SELECT identitas. */
const queryMock = vi.fn(async (sql: string, params: any[] = []) => {
  const s = sql.replace(/\s+/g, ' ').trim();

  // Cek duplikat saat ganti kode
  if (s.includes('UPPER(sku) = UPPER($2) AND id <> $3')) {
    return { rows: [], rowCount: 0 };
  }
  if (s.startsWith('SELECT * FROM sku_master WHERE id = $1 AND toko_id = $2')) {
    return params[1] === TOKO_SESI ? { rows: [{ id: SKU_ID, sku: 'LM-1', nama: 'Lemari', harga_beli_baru: 0 }] } : { rows: [] };
  }
  if (s.includes('FROM sku_master WHERE toko_id = $1 AND id = $2')) {
    return params[0] === TOKO_SESI
      ? { rows: [{ id: SKU_ID, sku: 'LM-1', nama: 'Lemari Portable', kategori: 'Furnitur', satuan: 'pcs', harga_jual: 750000, harga_beli_baru: 0 }] }
      : { rows: [] };
  }
  if (s.startsWith('UPDATE sku_master SET sku =') || s.startsWith('UPDATE sku_master SET ') && s.includes('RETURNING *')) {
    return { rows: [{ id: SKU_ID, sku: params[0], nama: params[1], kategori: params[2], satuan: params[3], harga_jual: 0, harga_beli_baru: 0 }], rowCount: 1 };
  }
  if (s.startsWith('SELECT id, created_at, sku')) {
    return { rows: [] };
  }
  return { rows: [], rowCount: 0 };
});

vi.mock('@/lib/db', () => ({
  query: (sql: string, params?: any[]) => queryMock(sql, params),
  queryRow: async (sql: string, params?: any[]) => (await queryMock(sql, params)).rows[0] || null,
  queryRows: async (sql: string, params?: any[]) => (await queryMock(sql, params)).rows,
}));

import { GET, PUT } from './route';

function cookieSesi(tokoId = TOKO_SESI): string {
  const token = signAuthToken({ sub: 'admin@toko.id', name: 'Admin', tokoId, role: 'admin', roles: ['admin'] });
  return `auth_token=${token}`;
}

function reqPUT(body: unknown, tokoId?: string) {
  return new Request('http://localhost/api/sku-master', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', cookie: cookieSesi(tokoId) },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  queryMock.mockClear();
});

describe('PUT /api/sku-master (ubah SKU Produksi)', () => {
  it('mengubah SKU memakai toko sesi (bukan DEFAULT_TOKO)', async () => {
    const res = await PUT(reqPUT({ id: SKU_ID, sku: 'LM-1', nama: 'Lemari Portable', kategori: 'Furnitur', satuan: 'pcs' }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.item.nama).toBe('Lemari Portable');

    // Lookup identitas & UPDATE harus memakai toko sesi.
    const pakaiTokoSesi = queryMock.mock.calls.some(
      c => String(c[0]).includes('toko_id = $2') && c[1]?.[1] === TOKO_SESI
    );
    expect(pakaiTokoSesi).toBe(true);
  });

  it('menolak bila SKU tidak ada di toko sesi (404), bukan sukses palsu', async () => {
    const res = await PUT(reqPUT({
      id: SKU_ID, sku: 'LM-1', nama: 'X', kategori: '', satuan: 'pcs',
    }, 'd3d3d3d3-3333-3333-3333-333333333333'));
    expect(res.status).toBe(404);
  });

  it('400 bila id tidak dikirim', async () => {
    const res = await PUT(reqPUT({ sku: 'LM-1', nama: 'X' }));
    expect(res.status).toBe(400);
  });
});

describe('GET /api/sku-master?cek=<id>', () => {
  it('mengembalikan satu SKU untuk form mode ubah', async () => {
    const res = await GET(new Request(`http://localhost/api/sku-master?cek=${SKU_ID}`, {
      headers: { cookie: cookieSesi() },
    }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.id).toBe(SKU_ID);
    expect(body.sku).toBe('LM-1');
  });

  it('404 bila SKU bukan milik toko sesi', async () => {
    const res = await GET(new Request(`http://localhost/api/sku-master?cek=${SKU_ID}`, {
      headers: { cookie: cookieSesi('d3d3d3d3-3333-3333-3333-333333333333') },
    }));
    expect(res.status).toBe(404);
  });
});
