import type { TransactionResponse } from '@/app/types';
import type { Point } from './portfolioPriceHistory';

type Trade = Pick<TransactionResponse, 'stockCd' | 'transDt' | 'transType' | 'qty' | 'currency'>;
type Session = { date: string; value: number; factor: number };

// Both sides of a daily return use the same quantities and exchange rates.
// Trades at the close change weights for the following session.
export function priceSessions(points: Point[], sortedTrades: Trade[],
  convert: (amount: number, currency: string) => number): Session[] {
  const daily = new Map<string, Point[]>();
  for (const point of points) {
    if (!(point.close > 0)) continue;
    if (!daily.has(point.date)) daily.set(point.date, []);
    daily.get(point.date)!.push(point);
  }
  const prices = new Map<string, number>();
  const holdings = new Map<string, { qty: number; currency: string }>();
  const sessions: Session[] = [];
  let cursor = 0;
  let previous = 0;
  function valuation() {
    let total = 0;
    for (const [code, holding] of holdings) {
      const price = prices.get(code);
      if (!price) return undefined;
      total += convert(price * holding.qty, holding.currency);
    }
    return total;
  }
  let pending = 1;
  for (const date of [...daily.keys()].sort()) {
    for (const point of daily.get(date)!) prices.set(point.stockCd, point.close);
    const marked = valuation();
    if (previous > 0 && marked != null) pending *= marked / previous;
    while (cursor < sortedTrades.length && sortedTrades[cursor].transDt.slice(0, 10) <= date) {
      const t = sortedTrades[cursor++];
      const qty = (holdings.get(t.stockCd)?.qty ?? 0) + (t.transType === 'BUY' ? t.qty : -t.qty);
      if (qty > 0) holdings.set(t.stockCd, { qty, currency: t.currency });
      else holdings.delete(t.stockCd);
    }
    const value = valuation();
    previous = value ?? 0;
    if (!cursor || value == null) continue;
    sessions.push({ date, value, factor: pending });
    pending = 1;
  }
  return sessions;
}

export function principalTrend(sessions: Session[], principal: number) {
  let index = 1;
  return sessions.map(({ date, factor }, i) => {
    if (i > 0) index *= factor;
    return { date, value: principal * index, returnPct: (index - 1) * 100 };
  });
}
