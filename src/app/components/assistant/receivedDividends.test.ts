import { expect, it } from "vitest";
import { asksReceivedDividends, receivedAnswer } from "./receivedDividends";

it("수령 합계 질문과 기존 분석 질문을 구분한다", () => {
  expect(asksReceivedDividends("내 포트폴리오 기준 배당을 얼마 받았는지 알려줘")).toBe(true);
  expect(asksReceivedDividends("총 배당금 얼마 받았어?")).toBe(true);
  expect(asksReceivedDividends("예상 배당금 얼마야")).toBe(false);
  expect(asksReceivedDividends("코카콜라 배당 이력 알려줘")).toBe(false);
});

it("배당락일 매수와 미래 지급은 빼고 전량 매도한 종목과 지급일 미확인분을 구분한다", () => {
  const buy = { stockCd: "ABC", transDt: "2025-01-01", transType: "BUY" as const, qty: 10, currency: "USD" };
  const row = { stockCd: "ABC", exDate: "2025-02-01", paymentDt: "2025-02-20", dividend: 2 };
  const answer = receivedAnswer([buy, { ...buy, transDt: row.exDate },
    { ...buy, transDt: "2025-02-10", transType: "SELL", qty: 20 }],
    [row, { ...row, exDate: "2025-02-02", paymentDt: null },
      { ...row, exDate: "2025-02-03", paymentDt: "2025-03-01" }], row.paymentDt);
  expect(answer).toContain("20.00");
  expect(answer).toContain("40.00");
});
