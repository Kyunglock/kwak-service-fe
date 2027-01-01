import type { TradeConfirmItem, TradeConfirmResponse } from "@/app/types";
import type { Turn } from "@/app/services/conversationService";
import { domesticCode } from "./stockLabel";

export function savedTradeTurn(result: TradeConfirmResponse, items: TradeConfirmItem[], names: Map<number, string>): Turn | undefined {
  const saved = new Map(result.results.filter(r => r.saved).map(r => [r.lineNo, r.stockCd]));
  const confirmed = items.filter(item => saved.has(item.lineNo));
  if (!confirmed.length) return;
  const lines = confirmed.map(item => {
    const code = saved.get(item.lineNo) || item.stockCd;
    const name = names.get(item.lineNo)?.trim();
    const label = !name || name === code ? code : domesticCode(code) ? name : name + " (" + code + ")";
    const action = item.transType === "BUY" ? "매수" : "매도";
    const currency = item.currency === "KRW" ? "원" : item.currency === "USD" ? "달러" : item.currency ?? "";
    return {
      title: label + " " + item.qty + "주 " + action,
      detail: item.transDt + " · " + label + " " + item.qty + "주 " + action + " · 주당 " +
        item.price.toLocaleString("ko-KR", { maximumFractionDigits: 12 }) + currency,
    };
  });
  return {
    intent: "TRADE_SAVED",
    question: lines.map(line => line.title).join(", "),
    answer: lines.length + "건을 기록했어요.\n" + lines.map(line => line.detail).join("\n"),
  };
}
