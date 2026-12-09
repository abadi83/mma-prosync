// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { pilot } from '@/app/lib/finKamiPreview';
import { saveFinKamiKey } from '@/lib/finKamiSecret';
import { POST } from './route';

vi.mock('@/app/lib/authToken', () => ({ AUTH_COOKIE: 'auth_token', verifyAuthToken: (role?: string) => role ? { role } : null }));
vi.mock('@/lib/finKamiSecret', () => ({ saveFinKamiKey: vi.fn() }));
const token = 'fk_live_test_fixture_only';
const req = (role = 'admin', origin = 'https://erp.example') => new NextRequest('https://erp.example/api/finkami/settings', {
  method: 'POST', headers: { host: 'erp.example', origin, cookie: `auth_token=${role}` }, body: JSON.stringify({ token }),
});
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

it('rejects non-admin and cross-origin requests', async () => {
  expect((await POST(req('staff'))).status).toBe(403);
  expect((await POST(req('admin', 'https://other.example'))).status).toBe(403);
  expect(saveFinKamiKey).not.toHaveBeenCalled();
});

it('leaves the previous credential intact unless FinKami confirms the pilot store', async () => {
  const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ data: [] }))
    .mockResolvedValueOnce(Response.json({ data: [{ id: pilot.id, marketplace: 'shopee' }] }));
  vi.stubGlobal('fetch', fetchMock);
  expect((await POST(req())).status).toBe(422);
  expect((await POST(req())).status).toBe(422);
  expect(saveFinKamiKey).not.toHaveBeenCalled();
  const res = await POST(req());
  expect(res.status).toBe(200);
  expect(await res.text()).not.toContain(token);
  expect(saveFinKamiKey).toHaveBeenCalledTimes(1);
  expect(saveFinKamiKey).toHaveBeenCalledWith(token);
});
