import { exchangeTable, type Rates } from "./portfolioProfit";
import { date, type Topic, type Trade } from "./portfolioReview";

function quote(code: string) {
  return /^\d{6}(?:\.(?:KS|KQ|KX))?$/i.test(code) ? "KRW" : "USD";
}
function currency(t: Trade) {
  const unit = t.currency?.trim().toUpperCase();
  if (!unit) return quote(t.stockCd);
  if (["$", "US$", "달러", "미국달러", "미화"].includes(unit)) return "USD";
  if (["₩", "원", "원화"].includes(unit)) return "KRW";
  return unit;
}
function target(t: Trade, topic: Topic) {
  return topic === "SPY" || topic === "QQQ" ? "USD" : quote(t.stockCd);
}
function needsMoney(topic: Topic) {
  return topic !== "dividend" && topic !== "daily";
}
export function needsRates(trades: Trade[], topic: Topic) {
  return trades.some(
    (t) =>
      (topic === "profit" && quote(t.stockCd) === "USD") ||
      (needsMoney(topic) && currency(t) !== target(t, topic)),
  );
}

export function prepareReview(
  trades: Trade[],
  topic: Topic,
  rates: Rates,
  today: string,
) {
  const { rate } = exchangeTable(rates, today);
  const excluded = new Map<string, string>();
  const converted = new Set<string>();
  const inferred = new Set<string>();
  const rows = trades.map((t) => {
    const code = t.stockCd;
    const from = currency(t),
      to = target(t, topic);
    if (!t.currency?.trim()) inferred.add(code);
    if (!needsMoney(topic) || from === to) return { ...t, currency: to };
    if (from !== "USD" && from !== "KRW") {
      excluded.set(code, code + " (" + from + ")");
      return;
    }
    const fx = rate(date(t));
    if (!Number.isFinite(fx)) {
      excluded.set(code, code + " (" + date(t) + " 환율 없음)");
      return;
    }
    converted.add(code);
    const factor = to === "USD" ? 1 / fx : fx;
    return {
      ...t,
      currency: to,
      price: t.price * factor,
      fee: (t.fee || 0) * factor,
      tax: (t.tax || 0) * factor,
    };
  });
  // Keep the entire position out if a missing leg would distort the cost basis.
  const valid = rows.filter((t): t is Trade => !!t && !excluded.has(t.stockCd));
  const groups = ["USD", "KRW"]
    .map((unit) => valid.filter((t) => t.currency === unit))
    .filter((group) => group.length);
  const notes = [
    inferred.size
      ? "통화가 비어 있어 종목 코드로 추정 · " + [...inferred].join(", ")
      : "",
    [...converted].some((c) => !excluded.has(c))
      ? "통화가 다른 거래는 거래일 또는 직전 공시 환율(Frankfurter)로 환산했어요."
      : "",
    excluded.size
      ? "통화 또는 환율 확인이 필요해 제외 · " +
        [...excluded.values()].join(", ")
      : "",
  ].filter(Boolean);
  return { groups, notes };
}
export function benchmarkPricesInUsd(code: string) {
  return quote(code) === "USD";
}
