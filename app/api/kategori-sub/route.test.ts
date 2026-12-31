import { describe, it, expect, beforeEach, vi } from 'vitest';
import { signAuthToken } from '@/app/lib/authToken';

const TOKO_SESI = 'b1b1b1b1-1111-1111-1111-111111111111';

/** Query palsu: mencatat SQL & parameter, membalas baris tiruan. */
const queryMock = vi.fn(async (sql: string, params: any[] = []) => {
  const s = sql.replace(/\s+/g, ' ').trim();
  if (s.startsWith('SELECT k.id, k.kode')) {
    return { rows: [
      { id: 'k1', kode: 'K01', nama: 'Material Dasar', urutan: 1, sub: [{ id: 's1', kode: 'K01-01', nama: 'Semen', urutan: 1 }] },
      { id: 'k2', kode: 'K07', nama: 'Listrik dan Lampu', urutan: 2, sub: [] },
    ], rowCount: 2 };
  }
  if (s.startsWith('INSERT INTO kategori_sub')) {
    return { rows: [{ id: `kat-${params[1]}` }], rowCount: 1 };
  }
  return { rows: [], rowCount: 1 };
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
  return new Request('http://localhost/api/kategori-sub', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', cookie: cookieSesi(tokoId) },
    body: JSON.stringify(body),
  });
}

beforeEach(() => { queryMock.mockClear(); });

describe('GET /api/kategori-sub', () => {
  it('mengembalikan kategori beserta sub kategori milik toko sesi', async () => {
    const res = await GET(new Request('http://localhost/api/kategori-sub', { headers: { cookie: cookieSesi() } }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toHaveLength(2);
    expect(body[0].sub[0].nama).toBe('Semen');
    expect(queryMock.mock.calls.some(c => c[1]?.[0] === TOKO_SESI)).toBe(true);
  });
});

describe('PUT /api/kategori-sub', () => {
  it('menyimpan seluruh daftar untuk toko sesi', async () => {
    const res = await PUT(reqPUT({
      kategori: [
        { kode: 'K01', nama: 'Material Dasar', sub: [{ kode: 'K01-01', nama: 'Semen' }, { nama: 'Pasir' }] },
        { nama: 'Listrik dan Lampu', sub: [{ nama: 'Kabel' }] },
      ],
    }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(Array.isArray(body)).toBe(true);
    // Kategori tanpa kode mendapat kode otomatis, dan sub tanpa kode ikut dinomori.
    const insertKat = queryMock.mock.calls.find(c => String(c[0]).includes('INSERT INTO kategori_sub'));
    expect(insertKat?.[1]?.[1]).toBe('K01');
    const insertSub = queryMock.mock.calls.filter(c => String(c[0]).includes('INSERT INTO subkategori'));
    expect(insertSub.some(c => c[1]?.[2] === 'K01-02' && c[1]?.[3] === 'Pasir')).toBe(true);
  });

  it('menolak daftar kosong dan nama ganda', async () => {
    const kosong = await PUT(reqPUT({ kategori: [] }));
    expect(kosong.status).toBe(400);

    const ganda = await PUT(reqPUT({
      kategori: [
        { nama: 'Material Dasar', sub: [{ nama: 'Semen' }] },
        { nama: 'material dasar', sub: [] },
      ],
    }));
    expect(ganda.status).toBe(400);
    expect((await ganda.json()).error).toContain('lebih dari sekali');
  });

  it('menolak sub kategori ganda di kategori berbeda', async () => {
    const res = await PUT(reqPUT({
      kategori: [
        { nama: 'Material Dasar', sub: [{ nama: 'Semen' }] },
        { nama: 'Lainnya', sub: [{ nama: 'semen' }] },
      ],
    }));
    expect(res.status).toBe(400);
  });

  it('400 bila field kategori bukan array', async () => {
    const res = await PUT(reqPUT({ kategori: 'Material' }));
    expect(res.status).toBe(400);
  });
});
