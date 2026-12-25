import type { DividendHistoryRecord } from '@/app/types';
import apiClient from '@/app/utils/apiClient';

const BASE_URL = '/api/v1/dividends';

// 포트폴리오별 예상 배당금 요약 조회
export const getDividendSummary = (portfolioId: number) => {
  return apiClient.get(`${BASE_URL}/portfolio/${portfolioId}/summary`);
};

// 포트폴리오별 종목별 배당금 목록 조회
export const getDividendsByPortfolio = (portfolioId: number, limit?: number) => {
  return apiClient.get(`${BASE_URL}/portfolio/${portfolioId}`, { params: { limit } });
};

type History = Record<string, DividendHistoryRecord[]>;
// The two optional cards share one request for this portfolio.
export function dividendLoader(id: number) {
  let request: Promise<History> | undefined;
  return () => {
    request ??= getDividendsByPortfolio(id, 100)
      .then(response => response.data.data ?? {})
      .catch(error => {
        request = undefined;
        throw error;
      });
    return request;
  };
}
