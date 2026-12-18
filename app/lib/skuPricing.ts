export type Pricing = { fee: number; fixed: number; target: number; discount: number };
export function validPricing(value: unknown): value is Pricing {
  if (!value || typeof value !== 'object') return false;
  const { fee, fixed, target, discount } = value as Pricing;
  return [fee, fixed, target, discount].every(n => Number.isFinite(n) && n >= 0) && fee < 100 && discount < 100 && fixed <= 1e12 && target <= 10000;
}
export function pricingEstimate(settings: Pricing, cost: number, price: number, discounted: number, discountPercent: number) {
  if (!validPricing(settings) || !Number.isFinite(cost) || cost <= 0 || !Number.isFinite(price) || price <= 0 || !Number.isFinite(discounted) || discounted < 0 || discounted > price || !Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent >= 100) return null;
  const effective = discounted > 0 ? discounted : price * (1 - discountPercent / 100);
  const profit = effective * (1 - settings.fee / 100) - settings.fixed - cost;
  return { profit, percent: profit / cost * 100, suggested: Math.ceil((cost * (1 + settings.target / 100) + settings.fixed) / (1 - settings.fee / 100) / (1 - settings.discount / 100)) };
}

export type PriceBaseline = Pricing & { cost: number; price?: number; discounted?: number; discountPercent?: number };
export function comparePricing(baseline: PriceBaseline, cost: number, price: number, discounted: number, discountPercent: number, mode: 'profit' | 'markup' | 'margin') {
  if (baseline.price === undefined || baseline.discounted === undefined || baseline.discountPercent === undefined) return null;
  const before = pricingEstimate(baseline, baseline.cost, baseline.price, baseline.discounted, baseline.discountPercent);
  const current = pricingEstimate(baseline, cost, price, discounted, discountPercent);
  if (!before || !current) return null;
  const saleBefore = baseline.discounted > 0 ? baseline.discounted : baseline.price * (1 - baseline.discountPercent / 100);
  const retained = discounted > 0 ? discounted / price : 1 - discountPercent / 100;
  const rate = baseline.fee / 100;
  const margin = before.profit / saleBefore;
  const denominator = mode === 'margin' ? 1 - rate - margin : 1 - rate;
  const profit = mode === 'markup' ? cost * before.percent / 100 : before.profit;
  const sale = mode === 'margin' ? (cost + baseline.fixed) / denominator : (cost + baseline.fixed + profit) / denominator;
  const suggested = Math.ceil(sale / retained);
  if (!(denominator > 0) || !(retained > 0) || !Number.isFinite(suggested) || suggested < 0) return null;
  return { before, current, suggested };
}
