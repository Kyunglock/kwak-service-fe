import api from "@/app/utils/apiClient";
import { getPortfolioDetail } from "@/app/services/portfolioService";
import { getDividendHistory } from "@/app/services/marketDividendService";
import { askMarketQuestion } from "@/app/services/marketQuestionService";
import type {
  DividendHistoryRecord,
  MarketQuestionSource,
  TransactionResponse,
} from "@/app/types";
import { receivedAnswer } from "./receivedDividends";
import { date, review, type Topic, type Point } from "./portfolioReview";
import { profitAnswer, type Rates } from "./portfolioProfit";

async function rates(): Promise<Rates> {
  // Fixed public range. Never send portfolio identifiers or trading dates.
  try {
    const res = await fetch(
      "https://api.frankfurter.dev/v1/2005-01-01..?base=USD&symbols=KRW",
      {
        signal: AbortSignal.timeout(10000),
        referrerPolicy: "no-referrer",
        credentials: "omit",
      },
    );
    if (res.ok) return (await res.json()).rates ?? {};
  } catch {
    return {};
  }
  return {};
}

export async function loadReview(
  topic: Topic,
  text: string,
  id: number,
): Promise<{ answer: string; sources?: MarketQuestionSource[] }> {
  const today = new Date().toLocaleDateString("sv-SE", {
    timeZone: "Asia/Seoul",
  });
  const all: TransactionResponse[] = (await getPortfolioDetail(id)).data.data
    .transactions;
  const trades = all
    .filter((t) => date(t) <= today)
    .sort(
      (a, b) => a.transDt.localeCompare(b.transDt) || a.transId - b.transId,
    );
  if (!trades.length)
    return { answer: "선택한 포트폴리오에 매매 기록이 없어요." };
  const codes = [...new Set(trades.map((t) => t.stockCd))];
  const divs: DividendHistoryRecord[] = [];
  if (topic === "profit" || topic === "dividend") {
    for (let i = 0; i < codes.length; i += 6) {
      const batch = await Promise.all(
        codes.slice(i, i + 6).map(getDividendHistory),
      );
      for (const response of batch) divs.push(...response.data.data);
    }
    if (topic === "dividend")
      return { answer: receivedAnswer(trades, divs, today) };
  }
  if (trades.some((t) => t.currency !== "USD"))
    return {
      answer:
        "이 분석은 달러 매매 기록만 지원합니다. 서로 다른 통화를 합산하지 않았어요.",
    };
  const prices: Point[] = [];
  async function load(list: string[], years: number) {
    const res = await api.get<{ data: Point[] }>(
      "/api/v1/stocks/price/history/batch",
      { params: { codes: list.join(","), years } },
    );
    prices.push(...res.data.data.filter((p) => p.date <= today));
  }
  if (topic !== "habits") {
    const benchmark = topic === "SPY" || topic === "QQQ";
    if (benchmark) await load([topic], 20);
    const rest = codes.filter((c) => !benchmark || c !== topic);
    for (let i = 0; i < rest.length; i += 50)
      await load(rest.slice(i, i + 50), 1);
  }
  if (topic === "profit")
    return {
      answer: profitAnswer(text, trades, prices, divs, today, await rates()),
    };
  const answer = review(topic, text, trades, prices);
  if (topic !== "daily" || /종목\s*만/.test(text)) return { answer };
  try {
    const news = (await askMarketQuestion("보유 종목 하루 뉴스", null, id)).data
      .data;
    return {
      answer:
        answer +
        "\n\n최근 보유 종목 뉴스 · 등락의 직접 원인으로 확인된 내용은 아닙니다.\n" +
        news.answer,
      sources: news.sources,
    };
  } catch {
    return { answer: answer + "\n\n관련 뉴스를 불러오지 못했어요." };
  }
}
