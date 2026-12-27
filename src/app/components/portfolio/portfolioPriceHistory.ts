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
