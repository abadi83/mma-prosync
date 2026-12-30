import { describe, it, expect, vi } from 'vitest';
import { signAuthToken } from '@/app/lib/authToken';

/**
 * Cek-duplikat dengan `abaikan`: kode milik SKU yang sedang diubah tidak boleh
 * dianggap bentrok (dipakai form SKU Produksi mode ubah).
 */

const TOKO_SESI = 'b1b1b1b1-1111-1111-1111-111111111111';
const SKU_ID = 'c2c2c2c2-2222-2222-2222-222222222222';

const queryMock = vi.fn(async (sql: string, params: any[] = []) => {
  const s = sql.replace(/\s+/g, ' ').trim();
  const abaikan = params[2] ?? null;
  if (s.includes('UPPER(sku) = UPPER($2)')) {
    // Baris yang ada: kode "LM-1" milik SKU_ID. Bila SKU_ID diabaikan -> kosong.
    if (abaikan === SKU_ID) return { rows: [] };
    return { rows: [{ id: SKU_ID, sku: 'LM-1', nama: 'Lemari' }] };
  }
  return { rows: [] };
});

vi.mock('@/lib/db', () => ({
  query: (sql: string, params?: any[]) => queryMock(sql, params),
  queryRow: async (sql: string, params?: any[]) => (await queryMock(sql, params)).rows[0] || null,
  queryRows: async (sql: string, params?: any[]) => (await queryMock(sql, params)).rows,
}));

import { GET } from './route';

function req(query: string) {
  const token = signAuthToken({ sub: 'a@b.c', name: 'A', tokoId: TOKO_SESI, role: 'admin', roles: ['admin'] });
  return new Request(`http://localhost/api/sku-master/cek-duplikat?${query}`, {
    headers: { cookie: `auth_token=${token}` },
  });
}

describe('GET /api/sku-master/cek-duplikat', () => {
  it('mendeteksi konflik untuk SKU baru', async () => {
    const body = await (await GET(req('sku=LM-1'))).json();
    expect(body.tersedia).toBe(false);
    expect(body.konflik?.sku).toBe('LM-1');
  });

  it('mengabaikan SKU yang sedang diubah (abaikan=<uuid>)', async () => {
    const body = await (await GET(req(`sku=LM-1&abaikan=${SKU_ID}`))).json();
    expect(body.tersedia).toBe(true);
    expect(body.konflik).toBeNull();
  });

  it('abaikan non-UUID tidak membuat query gagal (diabaikan)', async () => {
    const res = await GET(req('sku=LM-1&abaikan=bukan-uuid'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.konflik?.sku).toBe('LM-1');
  });

  it('400 bila sku kosong', async () => {
    const res = await GET(req('sku='));
    expect(res.status).toBe(400);
  });
});
