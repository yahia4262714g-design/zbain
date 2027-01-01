import type { Deal } from './types.ts';

export const CURRENCIES = ['₪', '$', 'د.أ'];

export const paidOf = (deal: Deal) => deal.payments.reduce((sum, p) => sum + p.amount, 0);
export const leftOf = (deal: Deal) => Math.max(0, (deal.agreed ?? 0) - paidOf(deal));

export function formatMoney(amount: number, currency: string): string {
  const text = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(amount);
  // Isolate the amount so the currency sign stays next to it inside Arabic text.
  return `\u2066${text} ${currency}\u2069`;
}

export function totals(deals: Deal[]) {
  const agreed = deals.reduce((sum, d) => sum + (d.agreed ?? 0), 0);
  const paid = deals.reduce((sum, d) => sum + paidOf(d), 0);
  const left = deals.reduce((sum, d) => sum + leftOf(d), 0);
  return { agreed, paid, left };
}
