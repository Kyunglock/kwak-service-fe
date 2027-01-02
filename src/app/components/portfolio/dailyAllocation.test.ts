import { expect, it } from 'vitest';
import { comparisonDate, dailyChanges, dailySnapshots } from './dailyAllocation';

const today = '2026-12-30';
const a = { stockCd: 'A', name: 'A', currency: 'USD', sector: 'IT', holdQty: 2,
  price: 150, value: 300, closePrice: 150, priceDt: today, priorDate: '2026-12-29', priorClose: 100 };
const b = { ...a, stockCd: 'B', name: 'B', sector: '은행', currency: 'KRW', holdQty: 1,
  price: 100000, closePrice: 100000, priorClose: 100000, value: 100 };
const fx = (amount: number, unit: string) => unit === 'KRW' ? amount / 1000 : amount;
const buy = { stockCd: 'A', currency: 'USD', transDt: today, transType: 'BUY' as const, qty: 1 };

it.each(['종목', '통화', '섹터'] as const)('%s 비중에 매매와 종가를 순차 반영한다', mode => {
  const result = dailySnapshots([a,b], [buy], new Map(), fx, today);
  if ('error' in result) throw Error(result.error);
  const changes = dailyChanges(result, mode);
  expect(changes[0]).toMatchObject({ from: 50, to: 75, delta: 25 });
  expect(changes[0].trade).toBeCloseTo(16.6667);
  expect(changes[0].price).toBeCloseTo(8.3333);
  expect(changes[0].delta + changes[1].delta).toBeCloseTo(0);
});

it('전량 매도는 0%까지, 신규 편입은 0%부터 비교한다', () => {
  const sold = { ...buy, stockCd: 'C', transType: 'SELL' as const };
  const prices = new Map([['C', [{ stockCd: 'C', date: a.priorDate, close: 100 }]]]);
  const data = dailySnapshots([a,b], [{ ...buy, qty: 2 }, sold], prices, fx, today);
  if ('error' in data) throw Error(data.error);
  const changes = dailyChanges(data, '종목');
  expect(changes.find(r => r.key === 'C')).toMatchObject({ from: 50, to: 0, trade: -50, price: 0 });
  expect(changes.find(r => r.key === 'A')?.from).toBe(0);
  expect(data.unknownSector).toBe(true);
});

it('직전 종가가 없으면 비중 변화를 추정하지 않는다', () => {
  expect(dailySnapshots([{ ...a, priorClose: undefined },b], [], new Map(), fx, today)).toHaveProperty('error');
});

it('현재가가 다음 거래일에 바뀌면 마지막 저장 종가를 기준으로 쓴다', () => {
  const data = dailySnapshots([{ ...a, price: 200, value: 400 },b], [], new Map(), fx, '2026-12-31');
  if ('error' in data) throw Error(data.error);
  expect(dailyChanges(data, '종목')[0]).toMatchObject({ from: 75, to: 80, trade: 0, price: 5 });
});

it('한 달 전 같은 날짜가 없으면 그 달 말일을 사용한다', () => {
  expect(comparisonDate('2024-03-31', '한 달')).toBe('2024-02-29');
  expect(comparisonDate('2027-01-02', '한 달')).toBe('2026-12-02');
});

it('기간별 휴장일 이전 종가와 기준일 이후 거래만 반영한다', () => {
  const history = new Map([a,b].map(r => [r.stockCd, ['2026-11-30','2026-12-22','2026-12-24'].map(date =>
    ({ date, stockCd: r.stockCd, close: r.priorClose }))]));
  const trades = [{ ...buy, transDt: '2026-12-22' }];
  const compare = (period: '일주일' | '한 달') => {
    const data = dailySnapshots([a,b], trades, history, fx, today, period);
    if ('error' in data) throw Error(data.error);
    return { dates: data.dates, row: dailyChanges(data, '종목').find(r => r.key === 'A')! };
  };
  expect(compare('일주일').dates).toContain('12/22');
  expect(compare('일주일').row.trade).toBe(0);
  expect(compare('한 달').dates).toContain('11/30');
  expect(compare('한 달').row.trade).toBeCloseTo(16.6667);
});
