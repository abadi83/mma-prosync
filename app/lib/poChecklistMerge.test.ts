import { expect, it } from 'vitest';
import { itemKey, mergeUnion } from './syncMerge';
const key = 'mma_po_inventory_check';
it('identifies legacy rows by PO and SKU regardless of checklist status', () => {
  expect(itemKey(key, { noPO: 'PO1', sku: 'ABC', synced: false })).toBe(itemKey(key, { poNo: 'PO1', sku: 'abc', synced: true }));
});
it('never downgrades a confirmed receipt in either merge direction', () => {
  const done = { noPO: 'PO1', sku: 'A', synced: true, checked: true, updatedAt: 1 };
  const old = { ...done, synced: false, checked: false, updatedAt: 2 };
  expect(mergeUnion(key, [old], [done])).toEqual([done]);
  expect(mergeUnion(key, [done], [old])).toEqual([done]);
  expect(mergeUnion(key, [done, old], [])).toEqual([done]);
});
it('keeps different POs and SKUs separate', () => {
  expect(mergeUnion(key, [{ noPO: '1', sku: 'A' }, { noPO: '2', sku: 'A' }, { noPO: '1', sku: 'B' }], [])).toHaveLength(3);
});
