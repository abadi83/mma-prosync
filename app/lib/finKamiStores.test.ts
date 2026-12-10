import { expect, it } from 'vitest';
import { resolveStoreMapping, suggestStores } from './finKamiStores';

it('suggests minor name variants only within the same marketplace', () => {
  const source = { id: 'source', name: 'Mitra-Mulia Abaddi Official Store TikTok Shop', marketplace: 'tiktok' };
  const target = { id: 'target', nama: 'Mitra Mulia Abadi', marketplace: 'TikTok Shop' };
  const stores = [{ ...target, id: 'wrong', marketplace: 'Shopee' }, target];
  const result = suggestStores(source, stores);
  expect(result.map(r => r.store)).toEqual([target]);
  expect(result[0].score).toBeGreaterThan(0.85);
  expect(resolveStoreMapping({ sourceId: source.id, marketplace: 'tiktok', targetId: 'wrong' }, stores)).toBeUndefined();
  expect(resolveStoreMapping({ sourceId: source.id, marketplace: 'tiktok', targetId: target.id }, [{ ...target, nama: 'Nama baru' }])?.nama).toBe('Nama baru');
});
