import { expect, it } from 'vitest';
import { openSessions, openTrades, priceSessions, principalTrend, trendStart } from './priceTrend';

const buy = { stockCd: 'A', qty: 1, transDt: '2026-01-01', transType: 'BUY' as const, currency: 'USD' };
const quotes = (prices: number[], stockCd = 'A') =>
  prices.map((close, i) => ({ stockCd, date: '2026-01-0' + (i + 1), close }));
const fx = (v: number, currency: string) => currency === 'KRW' ? v / 1000 : v;

it('가격이 같으면 추가 매수와 매도에도 원금이 유지된다', () => {
  const sessions = priceSessions(quotes([100,100,100]), [buy,
    { ...buy, qty: 5, transDt: '2026-01-02' }, { ...buy, transType: 'SELL', qty: 4, transDt: '2026-01-03' }], fx);
  expect(principalTrend(sessions, 200).map(p => p.value)).toEqual([200,200,200]);
});

it('매매일 이전 수량으로 변동을 계산하고 다음 날부터 변경한 비중을 쓴다', () => {
  const sessions = priceSessions([...quotes([100,110,110]), ...quotes([50000,110000,132000], 'B')],
    [buy, { ...buy, transDt: '2026-01-02', stockCd: 'B', currency: 'KRW' }], fx);
  const series = principalTrend(sessions, 1000);
  expect(series[1].value).toBeCloseTo(1100);
  expect(series[2].returnPct).toBeCloseTo(21);
  expect(principalTrend(sessions.slice(1), 1000)[1].value).toBeCloseTo(1100);
});

it('전량 매도 후 재진입할 때 미보유 기간의 등락을 제외한다', () => {
  const sessions = priceSessions(quotes([100,90,120,132]), [buy,
    { ...buy, transType: 'SELL', transDt: '2026-01-02' }, { ...buy, transDt: '2026-01-03' }], fx);
  expect(principalTrend(sessions, 100)[3].value).toBeCloseTo(99);
});

it('현재 보유 수량을 역산해 과거 보유분과 전량 매도한 다른 종목을 제외한다', () => {
  const position = { stockCd: 'A', currency: 'USD', buyDt: '2026-01-01', holdQty: 2 };
  const trades = openTrades([position], [
    { ...buy, transId: 1 },
    { ...buy, transId: 2, stockCd: 'B' },
    { ...buy, transId: 3, transDt: '2026-01-03', transType: 'SELL' },
    { ...buy, transId: 4, transDt: '2026-01-03', qty: 3 },
    { ...buy, transId: 5, transDt: '2026-01-04', transType: 'SELL' },
  ], '2026-01-05');
  expect(trades.map(t => t.transDt)).toEqual(['2026-01-03','2026-01-04']);
  const sessions = openSessions([...quotes([100,200,50,55]), ...quotes([10,20,30,40,50], 'B')], trades, fx);
  expect(sessions.map(s => s.date)).toEqual(['2026-01-03','2026-01-04']);
  expect(principalTrend(sessions, 100)[1].returnPct).toBeCloseTo(10);
});

it('매수 전의 다른 종목 종가로 거래일을 만들지 않는다', () => {
  const trades = openTrades([{ stockCd: 'A', currency: 'USD', buyDt: '2026-01-03', holdQty: 1 }], [], '2026-01-05');
  expect(openSessions(quotes([10,20,30,40]), trades, fx).map(s => s.date)).toEqual(['2026-01-03','2026-01-04']);
});

it('주간과 월말, 윤년, 전체 기간의 경계를 구한다', () => {
  expect(trendStart('2026-01-03','일주일')).toBe('2025-12-27');
  expect(trendStart('2024-03-31','한 달')).toBe('2024-02-29');
  expect(trendStart('2026-05-31','3개월')).toBe('2026-02-28');
  expect(trendStart('2024-02-29','1년')).toBe('2023-02-28');
  expect(trendStart('2026-05-31','전체')).toBe('');
});
