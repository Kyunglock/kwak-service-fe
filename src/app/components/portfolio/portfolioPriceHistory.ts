import { isUsSession } from './usSessions';
import api from '@/app/utils/apiClient';
import type { PortfolioItemResponse, TransactionResponse } from '@/app/types';

export type Point = { date: string; close: number; stockCd: string };
export type PriceHistory = { codes: string; points: Point[]; failed: boolean };

export async function loadPriceHistory(
  positions: PortfolioItemResponse[],
  transactions: TransactionResponse[],
  signal: AbortSignal,
  previous?: PriceHistory,
): Promise<PriceHistory> {
  const list = Array.from(new Set([...positions, ...transactions].map(x => x.stockCd))).sort();
  const codes = list.join(',');
  if (previous && !previous.failed && previous.codes === codes) return previous;

  try {
    const requests = [];
    for (let i = 0; i < list.length; i += 50) {
      requests.push(api.get<{ data: Point[] }>('/api/v1/stocks/price/history/batch', {
        params: { codes: list.slice(i, i + 50).join(',') },
        signal,
      }));
    }
    const responses = await Promise.all(requests);
    const usCodes = new Set([...positions, ...transactions].filter(row => row.currency === 'USD').map(row => row.stockCd));
    const points = responses.flatMap(r => r.data.data ?? [])
      .filter(p => !usCodes.has(p.stockCd) || isUsSession(p.date));
    return { codes, points, failed: false };
  } catch {
    return { codes, points: [], failed: true };
  }
}

// Multi-year requests are supported for a single ticker only. Limit concurrency.
export async function loadOlderCloses(key: string, signal: AbortSignal): Promise<Point[]> {
  const jobs: [string, string, number][] = JSON.parse(key);
  const result: Point[] = [];
  async function worker() {
    while (jobs.length && !signal.aborted) {
      const [codes, currency, years] = jobs.shift()!;
      const response = await api.get<{ data: Point[] }>('/api/v1/stocks/price/history/batch', {
        params: { codes, years }, signal,
      });
      for (const p of response.data.data ?? []) {
        if (p.stockCd === codes && (currency !== 'USD' || isUsSession(p.date))) result.push(p);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, jobs.length) }, worker));
  return result;
}
