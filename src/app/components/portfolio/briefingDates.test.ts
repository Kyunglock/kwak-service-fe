import { isUsSession } from './usSessions';
import { describe, expect, it } from 'vitest';
import { comparisonPoints, dateRange, previousSession, previousUsDay, shiftDate, stockPoints } from './briefingDates';

describe('브리핑 날짜', () => {
  const points = ['2026-12-28','2026-12-24','2026-12-23'].map(date => ({ date }));
  it('오늘과 미래 시세를 제외하고 휴장 전 마지막 종가를 찾는다', () => {
    const quotes = ['2026-12-29', '2026-12-24', '2026-12-28', '2026-12-23'].map(date => ({ date, close: 100 }));
    expect(previousSession('2026-12-28', [quotes, [{ date: '2026-12-25', close: 125 }]])).toBe('2026-12-24');
    expect(previousSession('2026-12-28', [])).toBeNull();
  });
  it('미국 휴장일에 가격이 기록되어도 조기 폐장한 24일을 선택한다', () => {
    expect(previousUsDay('2026-12-27')).toBe('2026-12-24');
    expect(previousUsDay('2026-12-28')).toBe('2026-12-24');
    expect(isUsSession('2026-12-24')).toBe(true);
    expect(isUsSession('2026-12-25')).toBe(false);
    expect(isUsSession('2026-04-03')).toBe(false);
    expect(isUsSession('2026-07-03')).toBe(false);
    expect(isUsSession('2027-12-24')).toBe(false);
    expect(isUsSession('2027-12-31')).toBe(true);
    expect(previousSession('2026-07-04', [[{ date: '2026-07-03', close: 90 }]], false)).toBe('2026-07-03');
  });
  it('하루는 직전 거래일 종가부터 비교한다', () => {
    expect(comparisonPoints(points,dateRange('2026-12-28','2026-12-28'))).toEqual([points[1],points[0]]);
  });
  describe('국내 종목 기준일', () => {
    const preset = { ...dateRange('2026-12-31', '2026-12-31'), before: '2027-01-02' };
    const history = [{ date: '2026-12-29', close: 100 }, { date: '2026-12-30', close: 110 }];
    it('미국만 개장한 날에는 국내 직전 거래일을 비교한다', () => {
      expect(stockPoints({ stockCd: '005930.KS' }, history, preset)).toEqual(history);
      expect(stockPoints({ stockCd: 'AAPL' }, history, preset)).toEqual([]);
    });
    it('이력이 없으면 잔고의 최근 두 종가를 사용한다', () => {
      expect(stockPoints({ stockCd: '005930', priceDt: '2026-12-30', closePrice: 110,
        priorDate: '2026-12-29', priorClose: 100 }, [], preset)).toEqual(history);
    });
    it('오늘 종가는 제외한다', () => {
      expect(stockPoints({ stockCd: '005930.KS', priceDt: '2027-01-02', closePrice: 130 }, history, preset)).toEqual(history);
    });
    it('직접 고른 날짜는 바꾸지 않는다', () => {
      expect(stockPoints({ stockCd: '005930.KS' }, history, dateRange('2026-12-31', '2026-12-31'))).toEqual([]);
    });
  });
  it('휴장일에 다른 날의 변동을 표시하지 않는다', () => {
    expect(comparisonPoints(points,dateRange('2026-12-27','2026-12-27'))).toEqual([]);
  });
  it('여러 날은 선택 범위 안에서만 비교한다', () => {
    expect(comparisonPoints(points,dateRange('2026-12-23','2026-12-27'))).toEqual([points[2],points[1]]);
  });
  it('윤일과 연도를 넘는 계산도 시작일과 종료일을 포함한다', () => {
    expect(dateRange('2024-02-28','2024-03-01').days).toBe(3);
    expect(shiftDate('2027-01-01',-1)).toBe('2026-12-31');
  });
});
