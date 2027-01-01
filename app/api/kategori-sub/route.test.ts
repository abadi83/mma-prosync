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
  if (s.startsWith('SELECT TRIM(m.kategori)')) {
    // getKategoriMentah
    return { rows: [{ nama: 'TOOLS', jumlahSku: 953 }, { nama: 'WATERING', jumlahSku: 541 }], rowCount: 2 };
  }
  if (s.startsWith('SELECT id FROM kategori_sub')) {
    return { rows: [], rowCount: 0 }; // belum ada duplikat
  }
  if (s.startsWith('SELECT kode FROM kategori_sub')) {
    return { rows: [{ kode: 'K01' }], rowCount: 1 };
  }
  if (s.startsWith('SELECT COUNT(*)')) {
    return { rows: [{ n: 1 }], rowCount: 1 };
  }
  if (s.startsWith('INSERT INTO kategori_sub')) {
    // daftarkanKategori: RETURNING id, urutan (kode dibuat SQL). simpanKategoriSub: RETURNING id.
    if (s.includes('urutan')) return { rows: [{ id: 'k1', urutan: 3 }], rowCount: 1 };
    return { rows: [{ id: `kat-${params[1]}` }], rowCount: 1 };
  }
  if (s.startsWith('INSERT INTO subkategori')) {
    return { rows: [{ id: 'sub1', kode: 'K01-02', nama: params[3], urutan: 2 }], rowCount: 1 };
  }
  if (s.startsWith('DELETE FROM')) {
    return { rows: [], rowCount: 1 };
  }
  return { rows: [], rowCount: 1 };
});

vi.mock('@/lib/db', () => ({
  query: (sql: string, params?: any[]) => queryMock(sql, params),
  queryRow: async (sql: string, params?: any[]) => (await queryMock(sql, params)).rows[0] || null,
  queryRows: async (sql: string, params?: any[]) => (await queryMock(sql, params)).rows,
}));

import { GET, POST, DELETE, PUT } from './route';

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

describe('GET /api/kategori-sub?mentah=1', () => {
  it('mengembalikan kategori mentah dari sku_master yang belum terdaftar', async () => {
    const res = await GET(new Request('http://localhost/api/kategori-sub?mentah=1', { headers: { cookie: cookieSesi() } }));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body).toEqual([
      { nama: 'TOOLS', jumlahSku: 953 },
      { nama: 'WATERING', jumlahSku: 541 },
    ]);
  });
});

describe('POST /api/kategori-sub', () => {
  it('mendaftarkan kategori baru', async () => {
    const res = await POST(new Request('http://localhost/api/kategori-sub', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: cookieSesi() },
      body: JSON.stringify({ nama: 'TOOLS' }),
    }));
    expect(res.status).toBe(201);
    const insert = queryMock.mock.calls.find(c => String(c[0]).includes('INSERT INTO kategori_sub'));
    expect(insert?.[1]?.[1]).toBe('TOOLS');
  });

  it('menambah sub kategori ke kategori tertentu', async () => {
    const res = await POST(new Request('http://localhost/api/kategori-sub', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: cookieSesi() },
      body: JSON.stringify({ kategoriId: 'k1', nama: 'Pasir' }),
    }));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.nama).toBe('Pasir');
  });

  it('menolak nama kosong', async () => {
    const res = await POST(new Request('http://localhost/api/kategori-sub', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: cookieSesi() },
      body: JSON.stringify({ nama: '   ' }),
    }));
    expect(res.status).toBe(400);
  });
});

describe('DELETE /api/kategori-sub', () => {
  it('menghapus kategori', async () => {
    const res = await DELETE(new Request('http://localhost/api/kategori-sub?id=k1', { headers: { cookie: cookieSesi() } }));
    expect(res.status).toBe(200);
    const del = queryMock.mock.calls.find(c => String(c[0]).includes('DELETE FROM kategori_sub'));
    expect(del).toBeTruthy();
  });

  it('menghapus sub kategori saat jenis=sub', async () => {
    const res = await DELETE(new Request('http://localhost/api/kategori-sub?id=s1&jenis=sub', { headers: { cookie: cookieSesi() } }));
    expect(res.status).toBe(200);
    const del = queryMock.mock.calls.find(c => String(c[0]).includes('DELETE FROM subkategori'));
    expect(del).toBeTruthy();
  });

  it('400 bila id kosong', async () => {
    const res = await DELETE(new Request('http://localhost/api/kategori-sub', { headers: { cookie: cookieSesi() } }));
    expect(res.status).toBe(400);
  });
});
