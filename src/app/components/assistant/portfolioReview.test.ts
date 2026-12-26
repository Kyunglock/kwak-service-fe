import { isDividendAnalysisQuestion, isHoldingsNewsQuestion } from "./questionIntent";
import { prepareReview, needsRates } from "./reviewCurrency";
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
          isDividendAnalysisQuestion(q) || isHoldingsNewsQuestion(q),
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

const today = "2025-01-06";
const kr = { ...buy, stockCd: "005930.KS", currency: "KRW", price: 50000 };
it("원화·달러 및 누락·소문자 통화가 있어도 분석을 계속한다", () => {
  const { groups, notes } = prepareReview(
    [{ ...buy, currency: " usd " }, { ...sell, currency: "" }, kr],
    "hold",
    {},
    today,
  );
  expect(groups.map((g) => g.length)).toEqual([2, 1]);
  expect(notes.join("")).toContain("ABC");
  expect(review("hold", "", groups[0], prices)).toContain("$60.00");
});
it("국내 주식은 환율 없이 원화 평가손익을 계산한다", () => {
  expect(needsRates([kr], "profit")).toBe(false);
  const result = profitAnswer(
    "",
    [kr],
    [{ stockCd: kr.stockCd, close: 51000, date: today }],
    [],
    today,
    {},
  );
  expect(result).toContain("₩10,000");
  expect(result).not.toContain("$");
  expect(result).not.toContain("Frankfurter");
});
it("미국 주식 원화 거래와 ETF 매수금에 거래일 환율을 적용한다", () => {
  const rates = { "2025-01-02": { KRW: 1250 } };
  const { groups } = prepareReview(
    [{ ...buy, currency: "원", price: 12500, fee: 1250 }, sell],
    "profit",
    rates,
    today,
  );
  expect(groups[0][0].price).toBe(10);
  expect(groups[0][0].fee).toBe(1);
  const etf = prepareReview([kr, buy], "SPY", rates, today);
  expect(review("SPY", "", etf.groups[0], prices)).toContain("$600.00");
});
it("환율 누락은 해당 종목만 제외하고 등락과 배당은 수량으로 처리한다", () => {
  const input = [buy, { ...sell, currency: "KRW" }, { ...buy, stockCd: "XYZ" }];
  const { groups, notes } = prepareReview(input, "profit", {}, today);
  expect(groups[0].map((t) => t.stockCd)).toEqual(["XYZ"]);
  expect(notes.join("")).toContain("ABC");
  for (const topic of ["daily", "dividend"] as const) {
    expect(needsRates(input, topic)).toBe(false);
    expect(prepareReview(input, topic, {}, today).groups[0]).toHaveLength(3);
  }
});

it("상승 및 하락 종목을 구분해 표시한 금액만 합산한다", () => {
  const tx = [buy, { ...buy, stockCd: "XYZ" }];
  const points = [
    ...prices,
    { stockCd: "XYZ", date: "2025-01-03", close: 11 },
    { stockCd: "XYZ", date: "2025-01-06", close: 9 },
  ];
  expect(review("daily", "하락 종목만", tx, points)).toContain(
    "하락 종목 합계 -$20.00",
  );
  expect(review("daily", "상승 종목만", tx, points)).toContain(
    "상승 종목 합계 $30.00",
  );
  expect(review("daily", "", tx, points)).toContain("등락 추정 $10.00");
});
it("종목별 투자 습관과 물타기 내역을 구분한다", () => {
  expect(review("habits", "종목별로는?", trades, [])).toContain(
    "ABC  $100.00 · 100.0%",
  );
  expect(review("habits", "물타기 내역", trades, [])).toContain(
    "추가 매수한 기록이 없어요",
  );
});
