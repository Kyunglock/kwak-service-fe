import type { BriefRange } from './briefingDates';
import type { TransactionResponse } from '@/app/types';

type Trade = Pick<TransactionResponse, 'stockCd' | 'currency' | 'transDt' | 'transId' | 'transType' | 'qty' | 'price' | 'fee' | 'tax'>;

export function realizedProfit(trades: Trade[], { start, end }: BriefRange, convert: (amount: number, currency: string) => number) {
  const lots = new Map<string, { qty: number; average: number; expenses: number }>();
  let profit = 0;
  const ordered = [...trades].sort((a, b) => a.transDt.localeCompare(b.transDt) || a.transId - b.transId);
  for (const t of ordered) {
    const date = t.transDt.slice(0, 10);
    if (date > end) break;
    const key = t.stockCd + '/' + t.currency;
    const lot = lots.get(key) ?? { qty: 0, average: 0, expenses: 0 };
    const expenses = (t.fee ?? 0) + (t.tax ?? 0);
    if (!(t.qty > 0) || !Number.isFinite(t.price)) return null;
    if (t.transType === 'BUY') {
      // Mirror the portfolio service's four-decimal moving average.
      const average = (lot.qty * lot.average + t.qty * t.price) / (lot.qty + t.qty);
      lot.average = Math.round(average * 10000) / 10000;
      lot.qty += t.qty;
      lot.expenses += expenses;
      lots.set(key, lot);
    } else {
      if (!lot.qty || t.qty > lot.qty + 1e-9) return null;
      const allocated = lot.expenses * (t.qty / lot.qty);
      // Earlier sales still reduce the remaining quantity and purchase expenses.
      if (date >= start) profit += convert((t.price - lot.average) * t.qty - allocated - expenses, t.currency);
      lot.expenses -= allocated;
      lot.qty -= t.qty;
      if (lot.qty < 1e-9) lots.delete(key);
    }
  }
  return profit;
}
