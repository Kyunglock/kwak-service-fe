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

it("종목별 질문에 통화별 합계와 종목별 누적액을 표시하고 미확인분을 분리한다", () => {
  expect(asksReceivedDividends("종목별로 배당금 얼마 받았는지 알려줘")).toBe(true);
  expect(asksReceivedDividends("종목별 예상 배당금 얼마야")).toBe(false);
  const buy = { stockCd: "ABC", transDt: "2025-01-01", transType: "BUY" as const, qty: 2, currency: "USD" };
  const row = { stockCd: "ABC", exDate: "2025-02-01", paymentDt: "2025-02-20", dividend: 3 };
  const answer = receivedAnswer([buy, { ...buy, stockCd: "DEF" }, { ...buy, stockCd: "KR", currency: "KRW" }],
    [row, { ...row, exDate: "2025-03-01", paymentDt: "2025-03-20" },
      { ...row, stockCd: "DEF" }, { ...row, stockCd: "KR", dividend: 500 },
      { ...row, exDate: "2025-04-01", paymentDt: null, dividend: 4 }], "2025-05-01");
  const [paid, unknown] = answer.split("\n\n");
  expect(paid.split("\n")[0]).toMatch(/18\.00.*1,000/);
  expect(paid).toMatch(/• ABC .*12\.00\n• DEF .*6\.00\n• KR .*1,000/);
  expect(unknown).toMatch(/미확인.*8\.00\n• ABC .*8\.00/);
});
