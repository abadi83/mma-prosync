import { describe, expect, it } from 'vitest';
import { findScannedCode } from './InventoryScanner';

describe('inventory scan matching', () => {
  const items = [{ sku: '00123' }, { sku: 'AB-CD' }];
  const find = (code: string) => findScannedCode(items, code, item => item.sku);
  it('matches exact SKU while ignoring case and outer whitespace', () => {
    expect(find(' ab-cd\n')).toBe(items[1]);
    expect(find('00123')).toBe(items[0]);
    expect(find('123')).toBeUndefined();
    expect(find('AB')).toBeUndefined();
    expect(find(' ')).toBeUndefined();
  });
  it('does not select an ambiguous code', () => {
    expect(findScannedCode(['A', 'a'], 'A', item => item)).toBeUndefined();
  });
});
