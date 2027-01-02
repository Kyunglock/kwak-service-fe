import {
  prepareReview,
  needsRates,
  benchmarkPricesInUsd,
} from "./reviewCurrency";
import { latestQuote } from "@/app/services/exchangeRate";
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
import { won, date, review, type Topic, type Point } from "./portfolioReview";
import { onlyFx, profitSummary, type Rates } from "./portfolioProfit";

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
  selected = "",
): Promise<{ answer: string; sources?: MarketQuestionSource[] }> {
  const today = new Date().toLocaleDateString("sv-SE", {
    timeZone: "Asia/Seoul",
  });
  const all: TransactionResponse[] = (await getPortfolioDetail(id)).data.data
    .transactions;
  const records = all
    .filter((t) => !selected || t.stockCd === selected)
    .filter((t) => date(t) <= today)
    .sort(
      (a, b) => a.transDt.localeCompare(b.transDt) || a.transId - b.transId,
    );
  if (!records.length)
    return {
      answer: selected
        ? selected + " 매매 기록이 없어요."
        : "선택한 포트폴리오에 매매 기록이 없어요.",
    };
  const benchmark = topic === "SPY" || topic === "QQQ";
  const input = benchmark
    ? records.filter((t) => t.transType === "BUY")
    : records;
  if (!input.length) return { answer: "비교할 매수 기록이 없어요." };
  const needsFx = needsRates(input, topic);
  const [fx, quote] = await Promise.all([
    needsFx ? rates() : {},
    needsFx && topic === "profit" ? latestQuote().catch(() => undefined) : undefined,
  ]);
  const { groups, notes } = prepareReview(input, topic, fx, today);
  const trades = groups.flat();
  if (!trades.length) return { answer: notes.join("\n") };
  const codes = [...new Set(trades.map((t) => t.stockCd))];
  const divs: DividendHistoryRecord[] = [];
  if ((topic === "profit" && !onlyFx(text)) || topic === "dividend") {
    for (let i = 0; i < codes.length; i += 6) {
      const batch = await Promise.all(
        codes.slice(i, i + 6).map(getDividendHistory),
      );
      for (const response of batch) divs.push(...response.data.data);
    }
    if (topic === "dividend")
      return {
        answer: [receivedAnswer(trades, divs, today), ...notes].join("\n"),
      };
  }
  const prices: Point[] = [];
  async function load(list: string[], years: number) {
    const res = await api.get<{ data: Point[] }>(
      "/api/v1/stocks/price/history/batch",
      { params: { codes: list.join(","), years } },
    );
    prices.push(...res.data.data.filter((p) => p.date <= today));
  }
  if (topic !== "habits") {
    if (benchmark) await load([topic], 20);
    const rest = codes.filter(
      (c) => !benchmark || (c !== topic && benchmarkPricesInUsd(c)),
    );
    for (let i = 0; i < rest.length; i += 50)
      await load(rest.slice(i, i + 50), 1);
  }
  const summaries =
    topic === "profit"
      ? groups.map((group) =>
          profitSummary(text, group, prices, divs, today, fx, quote),
        )
      : [];
  const sections = groups.map((group, i) => {
    const result = summaries[i]?.answer ?? review(topic, text, group, prices);
    return groups.length > 1
      ? (group[0].currency === "KRW" ? "[원화 종목]" : "[달러 종목]") +
          "\n" +
          result
      : result;
  });
  if (summaries.length > 1 && summaries.every((s) => s.total !== undefined)) {
    sections.unshift(
      (input.length === trades.length ? "전체" : "분석 가능 종목") +
        " 누적 손익 추정 " +
        won(summaries.reduce((n, s) => n + (s.total ?? 0), 0)),
    );
  }
  if (benchmark && codes.some((c) => !benchmarkPricesInUsd(c)))
    notes.push(
      "원화 종목은 ETF 매수금에 포함하고 원래 종목의 평가액 비교는 생략했어요.",
    );
  if (selected) sections.unshift(selected + " 기준");
  const answer = [...sections, ...notes].join("\n\n");
  if (selected || topic !== "daily" || /종목\s*만/.test(text))
    return { answer };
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
