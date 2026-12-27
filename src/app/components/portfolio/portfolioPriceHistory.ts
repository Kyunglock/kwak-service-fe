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
  const list = positions.length
    ? Array.from(new Set([...positions, ...transactions].map(x => x.stockCd))).sort()
    : [];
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
    return { codes, points: responses.flatMap(r => r.data.data ?? []), failed: false };
  } catch {
    return { codes, points: [], failed: true };
  }
}
