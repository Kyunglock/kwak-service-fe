import api from '@/app/utils/apiClient';
import type { ApiResponse } from '@/app/types';

export interface Forecast {
  id: number;
  player: number;
  name: string;
  proxy: boolean;
  mine?: boolean;
  canStop: boolean;
  ticker: string;
  benchmark: string;
  direction: 'UP' | 'DOWN';
  evidence: string;
  startDay: string;
  targetDay: string;
  baseDay: string | null;
  quoteDay: string | null;
  basePrice: number | null;
  baseIndex: number | null;
  price: number | null;
  indexValue: number | null;
  stockReturn: number | null;
  indexReturn: number | null;
  excess: number | null;
  hit: boolean | null;
  finishedAt: string | null;
  reason: string | null;
}

export interface Score {
  player: number;
  name: string;
  proxy: boolean;
  total: number;
  hits: number;
  reverseHits: number;
  streak: number;
  longestWin: number;
  longestLoss: number;
  average: number;
}

export interface Board {
  forecasts: Forecast[];
  scores: Score[];
  best: Score | null;
  worst: Score | null;
}

const path = '/api/v1/weather';
export const weather = {
  async board(day: string, week: boolean, signal: AbortSignal) {
    const result = await api.get<ApiResponse<Board>>(path, { params: { day, week }, signal });
    return result.data.data;
  },
  create: (draft: {
    ticker: string;
    direction: string;
    targetDay: string | null;
    evidence: string;
    guest: string;
  }) => api.post(path, draft),
  stop: (id: number, reason: string) => api.post(path + '/' + id + '/stop', { reason }),
  remove: (id: number) => api.delete(path + '/' + id),
};
