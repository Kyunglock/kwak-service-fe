import { expect, it } from 'vitest';
import { priceSessions, principalTrend } from './priceTrend';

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
