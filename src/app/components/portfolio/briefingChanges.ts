import type { TransactionResponse } from '@/app/types';
import { breakdown, type Holding, type Mode } from './allocationBreakdown';
import type { Point } from './portfolioPriceHistory';

// Brief any visible change; the floor only filters rounding noise (shown values use 2 decimals).
export const thresholds = { stock: 0.01, weight: 0.01 };
const modes: Record<string, Mode> = { allocation: '섹터', stockAllocation: '종목', currencyAllocation: '통화' };

// Rebuild both endpoints so purchases and sales affect the weights on the correct date.
export function largestWeightChange(
  ids: string[], rows: Holding[], trades: TransactionResponse[], prices: Map<string, Point[]>,
  start: string, end: string, convert: (amount: number, currency: string) => number,
  minimum = thresholds.weight,
  // Stocks compared on their own market's sessions: [before, after].
  sessions?: Map<string, { date: string; close: number }[]>,
) {
  const holdings = new Map(rows.map(row => [row.stockCd, row]));
  function snapshot(date: string, side: 0 | 1) {
    const quantities = new Map<string, number>();
    for (const t of trades) {
      if (t.transDt.slice(0, 10) > (sessions?.get(t.stockCd)?.[side].date ?? date)) continue;
      quantities.set(t.stockCd, (quantities.get(t.stockCd) ?? 0) + (t.transType === 'BUY' ? t.qty : -t.qty));
    }
    const result: Holding[] = [];
    for (const [code, qty] of quantities) {
      if (qty <= 0) continue;
      const row = holdings.get(code);
      const close = sessions?.get(code)?.[side].close ?? prices.get(code)?.find(p => p.date === date)?.close;
      if (!row || !close || close < 0) return [];
      result.push({ ...row, value: convert(close * qty, row.currency) });
    }
    return result;
  }
  const before = snapshot(start, 0), after = snapshot(end, 1);
  if (!before.length || !after.length) return;
  let best: { id: string; label: string; from: number; to: number; delta: number } | undefined;
  for (const id of ids) {
    const mode = modes[id];
    if (!mode) continue;
    const previous = new Map(breakdown(before, mode).map(p => [p.key, p.share]));
    for (const part of breakdown(after, mode)) {
      const from = previous.get(part.key) ?? 0;
      const delta = part.share - from;
      if (Math.abs(delta) < minimum || (best && Math.abs(delta) <= Math.abs(best.delta))) continue;
      best = { id, label: part.label, from, to: part.share, delta };
    }
  }
  return best;
}
