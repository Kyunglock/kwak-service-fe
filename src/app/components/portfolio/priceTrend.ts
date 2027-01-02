import { shiftDate } from './briefingDates';
import type { PortfolioItemResponse, TransactionResponse } from '@/app/types';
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

export const trendPeriods = ['일주일', '한 달', '3개월', '1년', '전체'] as const;
export type TrendPeriod = typeof trendPeriods[number];

export function trendStart(today: string, period: TrendPeriod) {
  if (period === '전체') return '';
  if (period === '일주일') return shiftDate(today, -7);
  const date = new Date(today);
  const months = period === '1년' ? 12 : period === '3개월' ? 3 : 1;
  date.setUTCMonth(date.getUTCMonth() - months + 1, 0);
  date.setUTCDate(Math.min(date.getUTCDate(), Number(today.slice(8))));
  return date.toISOString().slice(0, 10);
}

// Walk backwards from the actual balance. Once the balance was zero, earlier trades
// belong to a closed position, including a sale and repurchase on the same date.
export function openTrades(positions: Pick<PortfolioItemResponse, 'stockCd' | 'currency' | 'holdQty' | 'buyDt'>[],
  transactions: (Trade & { transId: number })[], today: string) {
  const remaining = new Map(positions.filter(p => p.holdQty > 0).map(p => [p.stockCd, p.holdQty]));
  const result: Trade[] = [];
  const sorted = [...transactions].sort((a,b) => b.transDt.localeCompare(a.transDt) || b.transId - a.transId);
  for (const t of sorted) {
    const qty = remaining.get(t.stockCd);
    if (!qty || t.transDt.slice(0,10) > today) continue;
    const used = t.transType === 'BUY' ? Math.min(qty, t.qty) : t.qty;
    result.push({ ...t, qty: used });
    const prior = qty + (t.transType === 'BUY' ? -used : used);
    if (prior < 1e-10) remaining.delete(t.stockCd);
    else remaining.set(t.stockCd, prior);
  }
  for (const p of positions) {
    const qty = remaining.get(p.stockCd);
    if (qty && p.buyDt && p.buyDt <= today) result.push({ ...p, qty, transDt: p.buyDt, transType: 'BUY' });
  }
  return result.reverse().sort((a,b) => a.transDt.localeCompare(b.transDt));
}

export function openSessions(points: Point[], trades: Trade[], convert: (amount: number, currency: string) => number) {
  const starts = new Map<string, string>();
  for (const t of trades) {
    if (t.transType === 'BUY' && !starts.has(t.stockCd)) starts.set(t.stockCd, t.transDt.slice(0,10));
  }
  return priceSessions(points.filter(p => {
    const start = starts.get(p.stockCd);
    return start && p.date >= start;
  }), trades, convert).filter(p => p.value > 0);
}
