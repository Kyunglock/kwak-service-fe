import { describe, expect, it } from 'vitest';
import { comparisonPoints, dateRange, previousSession, shiftDate } from './briefingDates';

describe('브리핑 날짜', () => {
  const points = ['2026-12-28','2026-12-24','2026-12-23'].map(date => ({ date }));
  it('오늘과 미래 시세를 제외하고 휴장 전 마지막 종가를 찾는다', () => {
    const quotes = ['2026-12-29', '2026-12-24', '2026-12-28', '2026-12-23'].map(date => ({ date, close: 100 }));
    expect(previousSession('2026-12-28', [quotes, [{ date: '2026-12-25', close: 0 }]])).toBe('2026-12-24');
    expect(previousSession('2026-12-28', [])).toBeNull();
  });
  it('하루는 직전 거래일 종가부터 비교한다', () => {
    expect(comparisonPoints(points,dateRange('2026-12-28','2026-12-28'))).toEqual([points[1],points[0]]);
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
