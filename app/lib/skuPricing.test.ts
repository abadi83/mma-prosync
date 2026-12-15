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
