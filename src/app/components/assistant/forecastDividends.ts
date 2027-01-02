import type { PortfolioItemResponse, DividendHistoryRecord } from "@/app/types";
import { stockLabel } from "./stockLabel";

export function forecastDividends(
  positions: PortfolioItemResponse[], history: Record<string, DividendHistoryRecord[]>,
  convert: (amount: number, currency: string) => number, today: string,
) {
  const cutoff = String(Number(today.slice(0, 4)) - 1) + today.slice(4);
  const stocks = positions.filter(p => p.holdQty > 0).map(p => {
    const months = Array<number>(12).fill(0);
    let perShare = 0;
    let fallback = false;
    for (const record of history[p.stockCd] ?? []) {
      const date = (record.paymentDt || record.exDate)?.slice(0, 10);
      const month = Number(date?.slice(5, 7)) - 1;
      const amount = Number(record.dividend);
      if (!date || date <= cutoff || date > today || !(month >= 0 && month < 12) || !Number.isFinite(amount) || amount <= 0) continue;
      months[month] += convert(amount * p.holdQty, p.currency);
      perShare += amount;
      if (!record.paymentDt) fallback = true;
    }
    return { code: p.stockCd, name: stockLabel(p), qty: p.holdQty, months, fallback,
      currency: p.currency, perShare, total: months.reduce((a, b) => a + b, 0) };
  }).sort((a, b) => b.total - a.total);
  const months = Array.from({ length: 12 }, (_, i) => stocks.reduce((sum, s) => sum + s.months[i], 0));
  return { stocks: stocks.filter(s => s.total > 0), missing: stocks.filter(s => !s.total),
    months, total: months.reduce((a, b) => a + b, 0) };
}
