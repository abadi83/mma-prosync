import { afterEach, expect, it, vi } from 'vitest';
import { fetchSkuImage } from './skuImageUrl';

afterEach(() => vi.unstubAllGlobals());

it('mengambil file gambar tanpa kredensial', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'image/png' } }));
  vi.stubGlobal('fetch', fetchMock);
  const file = await fetchSkuImage('https://example.com/image.png');
  expect(file.type).toBe('image/png');
  expect(file.size).toBe(3);
  expect(fetchMock).toHaveBeenCalledWith(expect.any(URL), expect.objectContaining({ credentials: 'omit' }));
});

it('menolak halaman produk dan URL non-HTTPS', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response('<html/>', { headers: { 'Content-Type': 'text/html' } }));
  vi.stubGlobal('fetch', fetchMock);
  await expect(fetchSkuImage('http://example.com/image.png')).rejects.toThrow('HTTPS');
  await expect(fetchSkuImage('https://example.com/product')).rejects.toThrow('bukan link halaman produk');
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
