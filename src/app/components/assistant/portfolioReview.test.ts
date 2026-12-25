import { it, expect } from "vitest";
import {
  reviewTopic,
  review,
  prompts,
  starters,
  type Trade,
  type Topic,
} from "./portfolioReview";
import { profitAnswer } from "./portfolioProfit";
import { asksReceivedDividends } from "./receivedDividends";

const buy: Trade = {
  stockCd: "ABC",
  transType: "BUY",
  transDt: "2025-01-02",
  qty: 10,
  price: 10,
  fee: 0,
  tax: 0,
  currency: "USD",
};
const sell: Trade = {
  ...buy,
  transType: "SELL",
  transDt: "2025-01-03",
  qty: 4,
  price: 12,
};
const trades = [buy, sell];
const prices = [
  { stockCd: "ABC", date: "2025-01-03", close: 12 },
  { stockCd: "ABC", date: "2025-01-06", close: 15 },
  { stockCd: "SPY", date: "2025-01-02", close: 50 },
  { stockCd: "SPY", date: "2025-01-06", close: 60 },
];

it("인기 질문 5개와 시작 버튼", () => {
  expect(
    [
      "내가 팔았던 주식을 안 팔았다면 지금 얼마야?",
      "내가 투자한 날짜에 똑같이 S&P500을 샀다면 얼마야?",
      "지금까지 배당금, 환차익, 매매 수익을 합쳐서 실제로 얼마 벌었어?",
      "내 매매 기록을 분석했을 때 가장 안 좋은 투자 습관이 뭐야?",
      "오늘 내 계좌가 떨어진 이유를 종목별 뉴스와 연결해서 알려줘.",
    ].map((q) => reviewTopic(q)),
  ).toEqual(["hold", "SPY", "profit", "habits", "daily"]);
  expect(starters.map((q) => reviewTopic(q))).toEqual([
    "hold",
    "SPY",
    "profit",
    "habits",
    "daily",
  ]);
});
it("후속 질문은 이전 주제에 따라 처리하고 매매 입력은 통과", () => {
  for (const [topic, qs] of Object.entries(prompts)) {
    for (const q of qs)
      expect(
        reviewTopic(q, topic as Topic) ||
          asksReceivedDividends(q) ||
          q === "보유 종목 하루 뉴스",
        q,
      ).toBeTruthy();
  }
  expect(reviewTopic("그럼 QQQ는?", "SPY")).toBe("QQQ");
  expect(reviewTopic("종목별로는?", "profit")).toBe("profit");
  expect(reviewTopic("종목별로는?")).toBeUndefined();
  expect(reviewTopic("QQQ 10주 매수", "SPY")).toBeUndefined();
});
it("부분 매도 수량의 차액과 잔여 보유분 등락", () => {
  expect(review("hold", "", trades, prices)).toContain(
    "$60.00 · 매도 대금 대비 $12.00",
  );
  expect(review("daily", "", trades, prices)).toContain("$18.00");
  expect(review("daily", "하락 종목만", trades, prices)).toContain(
    "해당 종목 없음",
  );
});
it("소수점 ETF와 원래 종목 보유 비교 및 과거 데이터 누락", () => {
  const result = review("SPY", "", trades, prices);
  expect(result).toContain("$120.00");
  expect(result).toContain("-$30.00");
  expect(
    review("SPY", "", [{ ...buy, transDt: "2020-01-01" }, buy], prices),
  ).toContain("1건 제외");
});
it("평단 아래 매수만 집계", () => {
  expect(
    review(
      "habits",
      "",
      [buy, { ...buy, price: 9 }, { ...buy, price: 11 }],
      [],
    ),
  ).toContain("평단 아래 매수 1건");
});
it("환차익과 비용, 지급 배당을 한 번씩 반영", () => {
  const div = {
    stockCd: "ABC",
    exDate: "2025-01-06",
    paymentDt: "2025-01-06",
    dividend: 1,
  };
  const result = profitAnswer(
    "종목별",
    [buy, { ...sell, fee: 1 }],
    prices,
    [div, { ...div, paymentDt: null }],
    "2025-01-06",
    {
      "2025-01-02": { KRW: 1000 },
      "2025-01-03": { KRW: 1100 },
      "2025-01-06": { KRW: 1200 },
    },
  );
  expect(result).toContain("66,900");
  expect(result).toContain("15,300");
  expect(result).toContain("미확인 배당 $6.00");
  expect(profitAnswer("", trades, prices, [], "2025-01-06", {})).toContain(
    "$38.00 (환율 제외)",
  );
});
