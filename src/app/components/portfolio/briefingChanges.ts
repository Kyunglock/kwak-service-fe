import type { TransactionResponse } from '@/app/types';
import { allocationKey, breakdown, type Holding, type Mode } from './allocationBreakdown';
import type { Point } from './portfolioPriceHistory';

export const thresholds = { stock: 5, trend: 3, weight: 2 };
const modes: Record<string, Mode> = { allocation: '섹터', stockAllocation: '종목', currencyAllocation: '통화' };

// Rebuild both endpoints so purchases and sales affect the weights on the correct date.
export function largestWeightChange(
  ids: string[], rows: Holding[], trades: TransactionResponse[], prices: Map<string, Point[]>,
  start: string, end: string, convert: (amount: number, currency: string) => number,
) {
  const holdings = new Map(rows.map(row => [row.stockCd, row]));
  function snapshot(date: string) {
    const quantities = new Map<string, number>();
    for (const t of trades) {
      if (t.transDt.slice(0, 10) > date) continue;
      quantities.set(t.stockCd, (quantities.get(t.stockCd) ?? 0) + (t.transType === 'BUY' ? t.qty : -t.qty));
    }
    const result: Holding[] = [];
    for (const [code, qty] of quantities) {
      if (qty <= 0) continue;
      const row = holdings.get(code);
      const close = prices.get(code)?.find(p => p.date === date)?.close;
      if (!row || !close || close < 0) return [];
      result.push({ ...row, value: convert(close * qty, row.currency) });
    }
    return result;
  }
  const before = snapshot(start), after = snapshot(end);
  if (!before.length || !after.length) return;
  let best: { id: string; label: string; from: number; to: number; delta: number; tickers: string[] } | undefined;
  for (const id of ids) {
    const mode = modes[id];
    if (!mode) continue;
    const previous = new Map(breakdown(before, mode).map(p => [p.key, p.share]));
    for (const part of breakdown(after, mode)) {
      const from = previous.get(part.key) ?? 0;
      const delta = part.share - from;
      if (Math.abs(delta) < thresholds.weight || (best && Math.abs(delta) <= Math.abs(best.delta))) continue;
      best = { id, label: part.label, from, to: part.share, delta,
        tickers: after.filter(row => allocationKey(row, mode) === part.key).map(row => row.stockCd) };
    }
  }
  return best;
}
