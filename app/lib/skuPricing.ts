export type Pricing = { fee: number; fixed: number; target: number; discount: number };
export function validPricing(value: unknown): value is Pricing {
  if (!value || typeof value !== 'object') return false;
  const { fee, fixed, target, discount } = value as Pricing;
  return [fee, fixed, target, discount].every(n => Number.isFinite(n) && n >= 0) && fee < 100 && discount < 100 && fixed <= 1e12 && target <= 10000;
}
export function pricingEstimate(settings: Pricing, cost: number, price: number, discounted: number, discountPercent: number) {
  if (!validPricing(settings) || !Number.isFinite(cost) || cost <= 0 || !Number.isFinite(price) || price <= 0) return null;
  const effective = discounted > 0 ? discounted : price * (1 - discountPercent / 100);
  const profit = effective * (1 - settings.fee / 100) - settings.fixed - cost;
  return { profit, percent: profit / cost * 100, suggested: Math.ceil((cost * (1 + settings.target / 100) + settings.fixed) / (1 - settings.fee / 100) / (1 - settings.discount / 100)) };
}
