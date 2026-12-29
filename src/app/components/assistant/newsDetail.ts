import type { NewsRequest, Turn } from "@/app/services/conversationService";
import type { MarketQuestionFollowUp, PortfolioItemResponse } from "@/app/types";

export const asksForDetail = (text: string) => /자세|상세|구체적|심층|깊게/.test(text);

/** "자세히"로 다시 물을 문장. "네"는 질문이 되지 못하므로 확인한 종목과 앞서 물은 날짜로 만든다. */
export function newsQuery(question: string, followUp?: MarketQuestionFollowUp | null): Pick<NewsRequest, "query"> {
  return { query: followUp?.awaiting === "STOCK_CONFIRM" && followUp.candidateStockCd
    ? `${followUp.candidateStockCd} ${followUp.periodHint ?? "최근"} 뉴스` : question };
}

export function newsFromTurn(turn?: Turn): NewsRequest | undefined {
  if (!turn || turn.followUp || turn.failed) return;
  if (turn.news) return turn.news;
  if (turn.intent === "HOLDINGS_NEWS" || (turn.intent === "daily" && turn.sources?.length) ||
      (turn.context?.purpose === "overview" && turn.sources?.length)) {
    return { query: "보유 종목 하루 뉴스", holdings: true };
  }
  if (turn.context?.purpose === "why" && turn.context.focus && turn.sources?.length) {
    return { query: turn.context.focus + " 최근 " + turn.context.days + "일 뉴스와 주요 이슈 알려줘", holdings: false };
  }
  if (turn.intent === "DAY_NEWS" || turn.intent === "STOCK_NEWS") {
    return { query: turn.question, holdings: false, detailed: asksForDetail(turn.question) };
  }
}

export function detailRequest(text: string, last: NewsRequest | undefined,
                              positions: Pick<PortfolioItemResponse, "stockCd" | "stockNmKo">[]): NewsRequest | undefined {
  if (!last || text.length > 200) return;
  const q = text.replace(/[\s?？!.]/g, "").toLowerCase();
  const more = /^(?:(?:그|이|위|해당|방금|아까|관련|방금말한|보유종목|전체)?(?:뉴스|기사|소식|내용|이슈)(?:를|을|좀)?)?(?:좀|조금|더|좀더|조금더)?(?:자세하게|자세히|상세하게|상세히|구체적으로|깊게|상세|더)(?:질문하기|보기|좀|설명|알려|말해|보여|풀어|해|줘|주세요|요|줄래)*$/;
  if (more.test(q)) return { ...last, detailed: true };
  if (!last.holdings) return;
  const matches = positions.filter(p => {
    const names = [p.stockCd, p.stockNmKo, /^GOOGL?$/.test(p.stockCd) ? "구글" : undefined];
    return names.some(name => {
      const alias = name?.toLowerCase().replace(/[\s.]/g, "");
      return alias && q.startsWith(alias) && more.test(q.slice(alias.length).replace(/^(은|는|만|도|의|좀)/, ""));
    });
  });
  if (matches.length === 1) return { ...last, ticker: matches[0].stockCd, detailed: true };
}
