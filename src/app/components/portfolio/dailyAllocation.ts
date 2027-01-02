import { shiftDate } from './briefingDates';
import type { PortfolioItemResponse, TransactionResponse } from '@/app/types';
import { breakdown, type Holding, type Mode } from './allocationBreakdown';
import type { Point } from './portfolioPriceHistory';

type Position = Holding & Pick<PortfolioItemResponse, 'holdQty' | 'priceDt' | 'closePrice' | 'priorClose' | 'priorDate'> & { price?: number };
type Trade = Pick<TransactionResponse, 'transDt' | 'transType' | 'stockCd' | 'currency' | 'qty'>;
type Snapshots = { before: Holding[]; traded: Holding[]; current: Holding[]; dates: string; unknownSector: boolean };
export type DailyResult = Snapshots | { error: string };

export type ComparisonPeriod = '하루' | '일주일' | '한 달';

export function comparisonDate(today: string, period: ComparisonPeriod) {
  if (period === '하루') return undefined;
  if (period === '일주일') return shiftDate(today, -7);
  const last = shiftDate(today.slice(0, 8) + '01', -1);
  return last.slice(0, 8) + (today.slice(8) < last.slice(8) ? today.slice(8) : last.slice(8));
}

export function dailySnapshots(rows: Position[], trades: Trade[], history: Map<string, Point[]>,
  convert: (value: number, currency: string) => number, today: string, period: ComparisonPeriod = '하루'): DailyResult {
  const target = comparisonDate(today, period);
  const positions = new Map(rows.map(r => [r.stockCd, r]));
  const currencies = new Map(trades.map(t => [t.stockCd, t.currency]));
  for (const r of rows) currencies.set(r.stockCd, r.currency);
  const sessions = new Map<string, Set<string>>();
  const closes = new Map<string, Map<string, number>>();
  for (const [code, currency] of currencies) {
    const row = positions.get(code);
    const prices = new Map<string, number>();
    const add = (date?: string, price?: number) => {
      if (date && date <= today && price && price > 0) prices.set(date, price);
    };
    for (const point of history.get(code) ?? []) add(point.date, point.close);
    add(row?.priceDt, row?.closePrice);
    add(row?.priorDate, row?.priorClose);
    closes.set(code, prices);
    const dates = sessions.get(currency) ?? new Set<string>();
    for (const date of prices.keys()) dates.add(date);
    sessions.set(currency, dates);
  }
  const base = new Map<string, string>();
  for (const [unit, dates] of sessions) {
    const ordered = [...dates].sort();
    if (target) {
      const date = ordered.reverse().find(day => day <= target);
      if (date) base.set(unit, date);
      continue;
    }
    const latest = ordered[ordered.length - 1];
    // A live quote after the last stored session already represents the next move.
    const live = latest < today && rows.some(r => r.currency === unit && r.price &&
      closes.get(r.stockCd)?.has(latest) && r.price !== closes.get(r.stockCd)?.get(latest));
    const start = live ? latest : ordered[ordered.length - 2];
    if (start) base.set(unit, start);
  }
  const net = new Map<string, number>();
  for (const t of trades) {
    const date = t.transDt.slice(0, 10);
    const start = base.get(currencies.get(t.stockCd)!);
    if (!start && t.transType === 'SELL' && date <= today && date >= shiftDate(target ?? today, -7))
      return { error: t.stockCd + '의 매도 전 종가가 없어 비교할 수 없습니다.' };
    if (!start || date <= start || date > today) continue;
    net.set(t.stockCd, (net.get(t.stockCd) ?? 0) + (t.transType === 'BUY' ? t.qty : -t.qty));
  }
  const before: Holding[] = [], traded: Holding[] = [];
  const labels = new Set<string>();
  let unknownSector = false;
  for (const [code, currency] of currencies) {
    const row = positions.get(code);
    const qty = row?.holdQty ?? 0;
    const oldQty = qty - (net.get(code) ?? 0);
    if (!qty && Math.abs(oldQty) < 1e-9) continue;
    const date = base.get(currency);
    const price = date && closes.get(code)?.get(date);
    if (!price || (qty && !row?.price)) return { error: code + '의 ' + period + ' 변화에 필요한 시세가 부족합니다.' };
    if (oldQty < -1e-9) return { error: code + '의 매매 내역과 보유 수량이 일치하지 않습니다.' };
    const info = row ?? { stockCd: code, name: code, currency, sector: '분류 미확인' };
    if (!row) unknownSector = true;
    labels.add(currency + ' ' + date.slice(5).replace('-', '/'));
    before.push({ ...info, value: convert(price * Math.max(0, oldQty), currency) });
    traded.push({ ...info, value: convert(price * qty, currency) });
  }
  if (!before.some(r => r.value > 0)) return { error: '비교 기준일에 보유한 종목이 없어 비중을 비교할 수 없습니다.' };
  return { before, traded, current: rows, dates: [...labels].join(' · '), unknownSector };
}

export function dailyChanges(data: Snapshots, mode: Mode) {
  const groups = (rows: Holding[]) => new Map(breakdown(rows, mode).map(p => [p.key, p]));
  const before = groups(data.before), traded = groups(data.traded), current = groups(data.current);
  return [...new Set([...current.keys(), ...before.keys()])].map(key => {
    const from = before.get(key)?.share ?? 0;
    const mid = traded.get(key)?.share ?? 0;
    const to = current.get(key)?.share ?? 0;
    return { key, label: (current.get(key) ?? before.get(key))!.label, from, to,
      delta: to - from, trade: mid - from, price: to - mid };
  }).sort((a,b) => Math.abs(b.delta) - Math.abs(a.delta));
}
