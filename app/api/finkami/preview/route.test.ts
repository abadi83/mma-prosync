// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { pilot } from '@/app/lib/finKamiPreview';
import { GET } from './route';

vi.mock('@/app/lib/authToken', () => ({ AUTH_COOKIE: 'auth_token', verifyAuthToken: (token: string) => token ? { role: token } : null }));
const request = (role?: string) => new NextRequest('http://localhost/api/finkami/preview?date=2026-12-01', { headers: role ? { cookie: `auth_token=${role}` } : {} });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('requires admin access and a configured key', async () => {
  vi.stubEnv('FINKAMI_API_KEY', '');
  expect((await GET(request())).status).toBe(401);
  expect((await GET(request('staff'))).status).toBe(403);
  expect((await GET(request('admin'))).status).toBe(503);
});

it('reads each page with payout dates and fills truncated items from matching detail', async () => {
  vi.stubEnv('FINKAMI_API_KEY', 'mock-key');
  const store = { id: pilot.id, marketplace: 'shopee' };
  const row = { row_type: 'order', order_id: 'A', order_date: '2026-11-29', payout_date: '2026-12-01', estimated: false, amount: 100, fees: 10, income: 90, items: [], more_items: 1 };
  const page = (n: number) => Response.json({ data: { store, date_basis: 'payout_date', period: { from: row.payout_date, to: row.payout_date }, pagination: { page: n, total_pages: 2, total_rows: 2, per_page: 50 }, orders: [n === 1 ? row : { ...row, order_id: 'B', more_items: 0 }] } });
  const fetchMock = vi.fn().mockResolvedValueOnce(page(1)).mockResolvedValueOnce(page(2)).mockResolvedValueOnce(Response.json({ data: { store, rows: [{ ...row, more_items: 0, items: [{ sku: '200150', actual_quantity: 4 }] }] } }));
  vi.stubGlobal('fetch', fetchMock);
  const res = await GET(request('admin'));
  expect(res.status).toBe(200);
  expect(res.headers.get('cache-control')).toBe('no-store');
  const body = await res.json();
  expect(body.orders).toHaveLength(2);
  expect(body.orders[0]).toMatchObject({ id: 'A', moreItems: 0, items: [{ sku: '200150', actual_quantity: 4 }] });
  expect(fetchMock.mock.calls[0][0]).toContain('date_basis=payout_date');
  expect(fetchMock.mock.calls[1][0]).toContain('page=2');
  expect(fetchMock.mock.calls[2][0]).toMatch(/\/orders\/A$/);
  expect(JSON.stringify(body)).not.toContain('mock-key');
});
