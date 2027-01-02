import { isUsSession } from './usSessions';
import { domesticCode } from '../assistant/stockLabel';
// `before` marks the default range: each stock then uses its own last session before that date.
export type BriefRange = { start: string; end: string; days: number; before?: string };

const day = 86400000;
export function todayKst() {
  return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
}

export function shiftDate(date: string, offset: number) {
  return new Date(Date.parse(date) + offset * day).toISOString().slice(0, 10);
}

export function previousUsDay(today: string) {
  let date = shiftDate(today, -1);
  while (!isUsSession(date)) date = shiftDate(date, -1);
  return date;
}

export function previousSession(today: string, histories: Iterable<{ date: string; close: number }[]>, usMarket = true) {
  const min = shiftDate(today, -89);
  let latest = '';
  for (const points of histories) {
    for (const { date, close } of points) {
      if (close > 0 && date >= min && date < today && date > latest && (!usMarket || isUsSession(date))) latest = date;
    }
  }
  return latest || null;
}

export function dateRange(start: string, end: string): BriefRange {
  return { start, end, days: 1 + (Date.parse(end) - Date.parse(start)) / day };
}

// Longest market closure to bridge. Older closes are stale, not the previous session.
const maxGap = 14;

// Both ends fall back to the latest session on or before the requested date,
// so every market follows one rule on weekends, holidays and missing closes.
export function sessionPoints<T extends { date: string }>(points: T[], range: BriefRange): T[] {
  const sorted = points.filter(p => p.date <= range.end).sort((a, b) => a.date.localeCompare(b.date));
  const last = sorted.length - 1;
  if (last < 1 || sorted[last].date < shiftDate(range.end, -maxGap)) return [];
  let base = last - 1;
  if (range.days > 1) {
    while (base > 0 && sorted[base].date > range.start) base--;
    // History starting inside the period, or only stale closes before it: use the first close in the period.
    if (sorted[base].date < shiftDate(range.start, -maxGap)) base++;
  } else if (sorted[base].date < shiftDate(sorted[last].date, -maxGap)) return [];
  return base < last ? sorted.slice(base) : [];
}

type Quote = { date: string; close: number };
type ClosingPrices = { stockCd: string; priceDt?: string; closePrice?: number; priorDate?: string; priorClose?: number };

export function closingQuotes(stock: ClosingPrices, points: Quote[]): Quote[] {
  const closes = new Map<string, number>();
  const add = (date?: string, close?: number) => {
    const day = date?.slice(0, 10);
    if (day && close && close > 0 && (domesticCode(stock.stockCd) || isUsSession(day))) closes.set(day, close);
  };
  add(stock.priorDate, stock.priorClose);
  add(stock.priceDt, stock.closePrice);
  for (const point of points) add(point.date, point.close);
  return Array.from(closes, ([date, close]) => ({ date, close }));
}

export function stockPoints(stock: ClosingPrices, points: Quote[], range: BriefRange): Quote[] {
  // The default range ends at each market's own last session before today.
  const end = range.before ? shiftDate(range.before, -1) : range.end;
  return sessionPoints(closingQuotes(stock, points), { ...range, end });
}
