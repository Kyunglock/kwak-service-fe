import type { DividendHistoryRecord, TransactionResponse } from "@/app/types";

type Trade = Pick<TransactionResponse, "stockCd" | "currency" | "transDt" | "transType" | "qty">;

export function asksReceivedDividends(text: string) {
  const q = text.replace(/\s/g, "");
  return /배당/.test(q) && /받았|받은|수령|입금|총배당|배당금?(총액|합계|누적)|누적배당|포트폴리오.*얼마/.test(q)
    && !/예상|예정|받을|매수|매도|올해|작년|이번달|지난달|\d+[년월]|언제/.test(q)
    && /^(내가?|제가?|지금까지|그동안|총|누적|받은|배당|포트폴리오|전체|수령|입금)/.test(q);
}

export function receivedAnswer(trades: Trade[], history: DividendHistoryRecord[], today: string) {
  if (!trades.length) return "선택한 포트폴리오에 배당금을 계산할 매매 기록이 없어요.";
  const totals = new Map<string, number>();
  const unconfirmed = new Map<string, number>();
  for (const row of history) {
    if (row.exDate > today || (row.paymentDt && row.paymentDt > today)) continue;
    const eligible = trades.filter(t => t.stockCd === row.stockCd && t.transDt.slice(0, 10) < row.exDate);
    const qty = eligible.reduce((sum, t) => sum + (t.transType === "BUY" ? 1 : -1) * Number(t.qty), 0);
    if (qty <= 0) continue;
    const bucket = row.paymentDt ? totals : unconfirmed;
    const currency = eligible[0].currency;
    bucket.set(currency, (bucket.get(currency) ?? 0) + qty * row.dividend);
  }
  const format = (values: Map<string, number>) => Array.from(values, ([currency, value]) =>
    value.toLocaleString("ko-KR", { style: "currency", currency })).join(" + ");
  const amount = format(totals);
  const summary = amount ? "지금까지 받은 총 배당금은 세전 약 " + amount + "입니다."
    : "지급일이 확인된 수령 대상 배당 내역이 없어요.";
  return summary + " 선택한 포트폴리오의 배당락일 전 보유 수량과 오늘까지의 지급일을 기준으로 계산한 추정액입니다."
    + (unconfirmed.size ? " 지급일 미확인 배당금은 별도로 세전 약 " + format(unconfirmed) + "이며, 수령 합계에서 제외했어요." : "");
}
