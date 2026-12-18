import { expect, it } from 'vitest';
import { pricingEstimate, validPricing } from './skuPricing';

const settings = { fee: 15, fixed: 1250, target: 80, discount: 0 };
it('recalculates margin when cost changes without changing the target', () => {
  expect(pricingEstimate(settings, 6270, 15221, 0, 0)?.percent).toBeCloseTo(86.4, 1);
  expect(pricingEstimate(settings, 7500, 15221, 0, 0)?.profit).toBeCloseTo(4187.85);
  expect(settings.target).toBe(80);
});
it('uses the explicit discounted price and rejects invalid inputs', () => {
  expect(pricingEstimate(settings, 7500, 15221, 10000, 10)?.profit).toBe(-250);
  expect(pricingEstimate(settings, 0, 15221, 0, 0)).toBeNull();
  expect(validPricing({ ...settings, fee: 100 })).toBe(false);
});

import { comparePricing } from './skuPricing';
it('preserves baseline profit, markup or margin without mutating inputs', () => {
  const baseline = { fee: 0, fixed: 0, target: 20, discount: 0, cost: 100000, price: 150000, discounted: 0, discountPercent: 0 };
  expect(comparePricing(baseline, 120000, 150000, 0, 0, 'profit')?.suggested).toBe(170000);
  expect(comparePricing(baseline, 120000, 150000, 0, 0, 'markup')?.suggested).toBe(180000);
  expect(comparePricing(baseline, 120000, 150000, 0, 0, 'margin')?.suggested).toBe(180000);
  expect(baseline.cost).toBe(100000);
  expect(baseline.price).toBe(150000);
  expect(comparePricing({ ...settings, cost: 100000 }, 120000, 150000, 0, 0, 'profit')).toBeNull();
  expect(pricingEstimate(settings, 100000, 150000, 160000, 0)).toBeNull();
});
