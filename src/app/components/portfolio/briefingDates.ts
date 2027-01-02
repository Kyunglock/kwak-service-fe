import { isUsSession } from './usSessions';
import { domesticCode } from '../assistant/stockLabel';
// `before` marks the default range: domestic stocks then use their own last session before that date.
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

// For a single trading date, include its previous close only when that date has a quote.
export function comparisonPoints<T extends {date: string}>(points: T[], range: BriefRange) {
  const selected = points.filter(p => p.date >= range.start && p.date <= range.end)
    .sort((a,b) => a.date.localeCompare(b.date));
  if (range.days === 1 && selected.length) {
    let previous: T | undefined;
    for (const p of points) {
      if (p.date < range.start && (!previous || p.date > previous.date)) previous = p;
    }
    if (previous) selected.unshift(previous);
  }
  return selected;
}

type Quote = { date: string; close: number };
type ClosingPrices = { stockCd: string; priceDt?: string; closePrice?: number; priorDate?: string; priorClose?: number };

// KRX and US holidays differ, so the US session may have no domestic close.
export function usesDomesticSession(stockCd: string, range: BriefRange) {
  return !!range.before && domesticCode(stockCd);
}

export function closingQuotes(stock: ClosingPrices, points: Quote[]): Quote[] {
  const closes = new Map<string, number>();
  const add = (date?: string, close?: number) => {
    if (date && close && close > 0) closes.set(date.slice(0, 10), close);
  };
  add(stock.priorDate, stock.priorClose);
  add(stock.priceDt, stock.closePrice);
  for (const point of points) add(point.date, point.close);
  return Array.from(closes, ([date, close]) => ({ date, close }));
}

export function stockPoints(stock: ClosingPrices, points: Quote[], range: BriefRange): Quote[] {
  if (!range.before || !domesticCode(stock.stockCd)) return comparisonPoints(points, range);
  const merged = closingQuotes(stock, points);
  const session = previousSession(range.before, [merged], false);
  return session ? comparisonPoints(merged, dateRange(session, session)) : [];
}
