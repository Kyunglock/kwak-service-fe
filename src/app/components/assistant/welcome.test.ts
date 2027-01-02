import { expect, test } from "vitest";
import { exampleReturn, holdingExamples, purchaseStart, purchaseValue } from "./welcome";
import type { PortfolioItemResponse, TransactionResponse } from "@/app/types";

test("첫 매수만 종목명으로 시작하고 완성된 매매와 질문은 기존 경로를 사용한다", () => {
  expect(purchaseStart("삼성전자", true)?.name).toBe("삼성전자");
  expect(purchaseStart("애플", false)).toBeUndefined();
  expect(purchaseStart("애플 1주 샀어", true)?.qty).toBe("1");
  for (const text of ["애플 1주 230달러에 매수", "배당금", "오늘 미장 요약", "애플 1주 팔았어"])
    expect(purchaseStart(text, true)).toBeUndefined();
});

test("수량과 단가의 단위, 소수점, 천 단위 표기를 구분한다", () => {
  const draft = { name: "삼성전자", qty: "10" };
  expect(purchaseValue("7만원", draft)).toBe("70000원");
  expect(purchaseValue("70,000원", draft)).toBe("70000원");
  expect(purchaseValue("230.5달러", draft)).toBe("230.5달러");
  expect(purchaseValue("2주", draft)).toBeUndefined();
  expect(purchaseValue("0", draft)).toBeUndefined();
  expect(purchaseValue("7만원", { name: "삼성전자" })).toBeUndefined();
});

test("변동이 큰 보유 종목을 제안하고 매도 이력이 있으면 총손익을 제안한다", () => {
  const positions = [{ stockCd: "AAPL" }, { stockCd: "NVDA", stockNmKo: "엔비디아" }] as PortfolioItemResponse[];
  const trades = [{ transType: "BUY", stockCd: "NVDA", transDt: "2026-05-01" },
    { transType: "BUY", stockCd: "AAPL", transDt: "2025-01-01" }] as TransactionResponse[];
  const examples = holdingExamples(positions, trades, {
    AAPL: { stockCd: "AAPL", previousClose: 100, currentPrice: 102, changePercent: 2, updatedAt: "2026-05-01" },
    NVDA: { stockCd: "NVDA", previousClose: 100, currentPrice: 96, changePercent: -4, updatedAt: "2026-05-01" },
  });
  expect(examples[0].question).toContain("오늘 내 종목");
  expect(examples[1].question).toBe("엔비디아 최근 뉴스 알려줘");
  expect(examples.some(e => e.question.includes("샀어"))).toBe(false);
  const ranked = holdingExamples(positions, trades, undefined, ["hold", "habits"]);
  expect(ranked[0]).toMatchObject({ popular: true, question: "내 매매 습관은 어때?" });
  expect(holdingExamples(positions, trades, undefined, [], 1)).not.toEqual(examples);
  expect(holdingExamples(positions, trades)[2].question).toContain("S&P500");
  expect(holdingExamples(positions, [...trades, { ...trades[0], transType: "SELL" }])[2].question).toContain("총손익");
});

test("가상 투자는 양쪽 기준일 근처에 실제 종가가 있어야 비교한다", () => {
  const rows = [{ stockCd: "NVDA", date: "2025-01-02", close: 100 }, { stockCd: "NVDA", date: "2025-12-31", close: 125 }];
  expect(exampleReturn(rows, "2026-01-01")).toContain("25.00%");
  expect(exampleReturn(rows.slice(1), "2026-01-01")).toContain("비교할 수 없어요");
});
