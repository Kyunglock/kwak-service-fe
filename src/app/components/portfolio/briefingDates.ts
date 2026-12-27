import { isUsSession } from './usSessions';
export type BriefRange = { start: string; end: string; days: number };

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
