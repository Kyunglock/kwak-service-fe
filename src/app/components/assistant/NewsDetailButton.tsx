import { useState } from "react";
import { BookOpenText } from "lucide-react";
import type { NewsRequest } from "@/app/services/conversationService";
import type { PortfolioItemResponse } from "@/app/types";

export function NewsDetailButton({ news, holdings, disabled, onAsk }: {
  news: NewsRequest; holdings: PortfolioItemResponse[]; disabled: boolean;
  onAsk: (text: string, request: NewsRequest) => void;
}) {
  const [ticker, setTicker] = useState("");
  const choose = news.holdings && !news.ticker && holdings.length > 1;
  const selected = choose ? ticker : news.ticker;
  return <div className="flex flex-wrap items-center gap-2 text-xs">
    {choose && <select aria-label="자세히 볼 뉴스 종목" value={ticker} disabled={disabled}
      onChange={e => setTicker(e.target.value)} className="max-w-full rounded-lg border bg-background px-2 py-2">
      <option value="">보유 종목 전체</option>
      {holdings.map(h => <option key={h.stockCd} value={h.stockCd}>{h.stockNmKo || h.stockCd}</option>)}
    </select>}
    <button disabled={disabled} type="button" className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 font-medium text-primary hover:bg-accent"
      onClick={() => onAsk((selected ? selected + " " : "") + "뉴스 자세히 알려줘",
        { ...news, ticker: selected || undefined, detailed: true })}>
      <BookOpenText size={15} />자세하게 질문하기
    </button>
  </div>;
}
