import type { DividendHistoryRecord, TransactionResponse } from "@/app/types";

type Trade = Pick<TransactionResponse, "stockCd" | "currency" | "transDt" | "transType" | "qty">;

export function asksReceivedDividends(text: string) {
  const q = text.replace(/\s/g, "");
  return /배당/.test(q) && /받았|받은|수령|입금|총배당|배당금?(총액|합계|누적)|누적배당|종목별.*얼마|포트폴리오.*얼마/.test(q)
    && !/예상|예정|받을|매수|매도|올해|작년|이번달|지난달|\d+[년월]|언제/.test(q)
    && /^(종목별|각종목|보유종목|내가?|제가?|지금까지|그동안|총|누적|받은|배당|포트폴리오|전체|수령|입금)/.test(q);
}

export function receivedAnswer(trades: Trade[], history: DividendHistoryRecord[], today: string) {
  if (!trades.length) return "선택한 포트폴리오에 배당금을 계산할 매매 기록이 없어요.";
  type Breakdown = Map<string, Map<string, number>>;
  const totals: Breakdown = new Map();
  const unconfirmed: Breakdown = new Map();
  for (const row of history) {
    if (row.exDate > today || (row.paymentDt && row.paymentDt > today)) continue;
    const eligible = trades.filter(t => t.stockCd === row.stockCd && t.transDt.slice(0, 10) < row.exDate);
    const qty = eligible.reduce((sum, t) => sum + (t.transType === "BUY" ? 1 : -1) * Number(t.qty), 0);
    if (qty <= 0) continue;
    const bucket = row.paymentDt ? totals : unconfirmed;
    const currency = eligible[0].currency;
    const stocks = bucket.get(currency) ?? new Map<string, number>();
    stocks.set(row.stockCd, (stocks.get(row.stockCd) ?? 0) + qty * row.dividend);
    bucket.set(currency, stocks);
  }

  function section(title: string, amounts: Breakdown) {
    const sums: string[] = [];
    const lines: string[] = [];
    for (const [currency, stocks] of amounts) {
      const fmt = new Intl.NumberFormat("ko-KR", { style: "currency", currency });
      const total = [...stocks.values()].reduce((sum, value) => sum + value, 0);
      sums.push(fmt.format(total));
      for (const [code, value] of [...stocks].sort((a, b) => b[1] - a[1])) {
        lines.push("• " + code + "  " + fmt.format(value));
      }
    }
    return [title + "  " + sums.join(" + "), ...lines].join("\n");
  }

  const sections = [totals.size
    ? section("지금까지 받은 총 배당금(세전 추정)", totals)
    : "지급일이 확인된 수령 대상 배당 내역이 없어요."];
  if (unconfirmed.size) {
    sections.push(section("지급일 미확인 배당금(세전 추정 · 수령 합계 제외)", unconfirmed));
  }
  sections.push("선택한 포트폴리오의 배당락일 전 보유 수량을 기준으로 계산했어요. 수령 합계에는 지급일이 오늘까지인 배당만 포함했어요.");
  return sections.join("\n\n");
}
