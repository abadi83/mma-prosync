import { expect, it } from 'vitest';
import { summarizeFinKamiStores } from './finKamiStoreSummary';

it('counts unique ready orders per master store and excludes conflicting statuses', () => {
  const source = { storeId: 'tiktok', name: 'Sink and Shower', marketplace: 'TikTok', failed: false };
  const ready = { orderId: '001', status: 'Perlu Dikirim' };
  const result = summarizeFinKamiStores([
    { ...source, orders: [ready, { ...ready, orderId: '002' }] },
    { ...source, orders: [ready, { orderId: '002', status: 'Batal' }] },
    { ...source, storeId: 'shopee', marketplace: 'Shopee', orders: [ready] },
    { ...source, storeId: 'failed', failed: true },
  ]);
  expect(result).toHaveLength(3);
  expect(result.find(s => s.storeId === 'tiktok')).toMatchObject({ total: 2, ready: 1, conflicts: 1, incomplete: false });
  expect(result.find(s => s.storeId === 'shopee')).toMatchObject({ total: 1, ready: 1 });
  expect(result.find(s => s.storeId === 'failed')).toMatchObject({ incomplete: true });
});
