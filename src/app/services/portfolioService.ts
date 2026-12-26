import apiClient from '@/app/utils/apiClient';
import type {
  PortfolioAddRequest,
  PortfolioModRequest,
  PortfolioResponse,
  PortfolioItemResponse,
  TransactionResponse,
} from '@/app/types';

const BASE_URL = '/api/v1/portfolios';

export interface PortfolioDashboardResponse {
  portfolios: PortfolioResponse[];
  activePortfolioId: number;
  positions: PortfolioItemResponse[];
  transactions: TransactionResponse[];
}

export interface PortfolioDetailResponse {
  portfolioId: number;
  positions: PortfolioItemResponse[];
  transactions: TransactionResponse[];
}

// 포트폴리오 단건 조회
export const getPortfolio = (portfolioId: number) => {
  return apiClient.get(`${BASE_URL}/${portfolioId}`);
};

// 사용자별 포트폴리오 목록 조회
export const getPortfoliosByUser = () => {
  return apiClient.get(`${BASE_URL}`);
};

// 포트폴리오 등록
export const addPortfolio = (data: PortfolioAddRequest) => {
  return apiClient.post(BASE_URL, data);
};

// 포트폴리오 수정
export const modifyPortfolio = (data: PortfolioModRequest) => {
  return apiClient.put(BASE_URL, data);
};

// 포트폴리오 삭제 (논리삭제 USE_YN = 'N')
export const removePortfolio = (portfolioId: number) => {
  return apiClient.delete(`${BASE_URL}/${portfolioId}`);
};

// 종목 탭 초기 로드 — 포트폴리오 목록 + 기본 포트폴리오의 positions/transactions 통합
export const getPortfolioDashboard = () => {
  return apiClient.get(`${BASE_URL}/dashboard`);
};

// 포트폴리오 전환 시 — positions + transactions 통합
export const getPortfolioDetail = (portfolioId: number) => {
  return apiClient.get(`${BASE_URL}/${portfolioId}/detail`);
};

export type PortfolioLayout = {
  cols: number;
  cards: { i: string; x: number; y: number; w: number; h: number; hidden?: boolean }[];
};

export async function getPortfolioLayout(id: number): Promise<PortfolioLayout | null> {
  // 배치 요청 도중 포트폴리오가 삭제될 수 있다. 404는 카드 영역에서만 처리한다.
  const response = await apiClient.get(BASE_URL + '/' + id + '/layout', {
    validateStatus: status => (status >= 200 && status < 300) || status === 404,
  });
  if (response.status === 404) throw new Error('포트폴리오 배치를 찾을 수 없습니다.');
  return response.data.data ?? null;
}

export async function savePortfolioLayout(id: number, layout: PortfolioLayout, initial = false): Promise<PortfolioLayout> {
  const response = await apiClient.put(BASE_URL + '/' + id + '/layout', layout, { params: { initial } });
  return response.data.data;
}
