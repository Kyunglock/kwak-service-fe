import { tickerLabel } from "./stockLabel";
import type { PortfolioItemResponse, TransactionResponse, StockPrice } from "@/app/types";
import { starters, type Point } from "./portfolioReview";

export type Purchase = { name: string; qty?: string; currency?: string };
export const simulation = "1년 전 엔비디아 1주를 샀다면?";
export type Suggestion = { question: string; label?: string; popular?: boolean };
export const firstExamples = ["삼성전자", "애플", "엔비디아"];

export function purchaseStart(text: string, empty: boolean): Purchase | undefined {
  const match = text.match(/^([가-힣A-Za-z0-9.&-]+)\s+(\d+(?:\.\d+)?)\s*주\s*(?:더\s*)?(?:샀어|매수)(?:요)?$/);
  if (match && Number(match[2]) > 0) return { name: match[1], qty: match[2] };
  if (empty && /^(?:[가-힣A-Za-z][가-힣A-Za-z0-9.&-]{0,23}|\d{6}(?:\.K[QS])?)$/i.test(text)
    && !/뉴스|배당|매수|매도|요약|분석|추천|투자|포트폴리오|어때|알려|보여|미장|시황|안녕|손익|수익|주가|최고가|최저가|리밸런/.test(text))
    return { name: text };
}

export function purchaseValue(text: string, purchase: Purchase) {
  const value = text.replace(/\s/g, "");
  const match = value.match(/^(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(만)?(원|달러|주)?$/);
  if (!match || (purchase.qty ? match[4] === "주" : match[3] || (match[4] && match[4] !== "주"))) return;
  const n = Number(match[1].replace(/,/g, "") + (match[2] ?? ""));
  if (!Number.isFinite(n) || n <= 0) return;
  if (!purchase.qty) return String(n);
  const currency = match[4] || (match[3] ? "원" : purchase.currency ?? "");
  return String(match[3] ? Math.round(n * 10000) : n) + currency;
}

export function holdingExamples(positions: PortfolioItemResponse[], trades: TransactionResponse[], prices?: Record<string, StockPrice>, popular: string[] = [], page = 0): Suggestion[] {
  if (!positions.length) return [];
  const move = (p: PortfolioItemResponse) => Math.abs(prices?.[p.stockCd]?.changePercent ?? 0);
  const focus = positions.reduce((a,b) => move(b) > move(a) ? b : a);
  const name = (p: PortfolioItemResponse) => p.stockNmKo?.trim() || tickerLabel(p);
  const sold = trades.some(t => t.transType === "SELL");
  const bought = trades.some(t => t.transType === "BUY");
  const items = [
    ["daily", "오늘의 등락", starters[4]],
    ["STOCK_NEWS", "종목 뉴스", name(focus) + " 최근 뉴스 알려줘"],
    ["profit", "실제 손익", starters[2]],
    ["SPY", "지수 비교", starters[1]],
    ["DIVIDEND_SUMMARY", "배당 전망", "연간 예상 배당금은 얼마야?"],
    ["hold", "매도 복기", starters[0]],
    ["habits", "매매 습관", starters[3]],
    ["QQQ", "지수 비교", "QQQ에 투자했다면?"],
  ].filter(([id]) => id !== "hold" || sold);
  const defaults = ["daily", "STOCK_NEWS", sold ? "profit" : bought ? "SPY" : "DIVIDEND_SUMMARY",
    sold || bought ? "DIVIDEND_SUMMARY" : "profit"];
  const order = [...new Set([...popular, ...defaults, ...items.map(([id]) => id)])];
  items.sort(([a], [b]) => order.indexOf(a) - order.indexOf(b));
  return Array.from({ length: 4 }, (_, i) => {
    const [id, label, question] = items[(page * 4 + i) % items.length];
    return { question, label, popular: popular.includes(id) };
  });
}

export function exampleReturn(points: Point[], today: string) {
  const start = String(Number(today.slice(0,4)) - 1) + today.slice(4);
  const rows = points.filter(p => p.stockCd === "NVDA" && p.date >= start && p.date <= today && p.close > 0)
    .sort((a,b) => a.date.localeCompare(b.date));
  const first = rows[0], last = rows[rows.length - 1];
  if (!last || Date.parse(first.date) - Date.parse(start) > 7 * 86400000 || Date.parse(today) - Date.parse(last.date) > 7 * 86400000)
    return "최근 1년의 엔비디아 종가가 충분하지 않아 비교할 수 없어요.";
  const diff = last.close - first.close;
  return "엔비디아 1주 · 종가 기준\n" + first.date + " $" + first.close.toFixed(2) + " → " + last.date + " $" + last.close.toFixed(2)
    + "\n주가 변동률 " + (100 * diff / first.close).toFixed(2) + "% · 평가손익 " + diff.toFixed(2) + "달러\n배당, 세금, 수수료와 환율은 제외했어요.";
}
