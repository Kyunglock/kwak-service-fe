import { expect, test } from "vitest";
import { valuationQuote } from "./stockLabel";

test.each(["005930", "005930.KS", "035720.KQ"])("%s 국내 종가로 평가손익을 계산한다", stockCd => {
  const quote = valuationQuote({ stockCd, closePrice: 176500, priceDt: "2026-12-30" }, 0);
  expect(quote.label).toBe("12/30 종가");
  expect(quote.price! * 2 - 340000).toBe(13000);
});

test("미국 종목의 현재가를 우선하고 누락 시세는 0으로 계산하지 않는다", () => {
  expect(valuationQuote({ stockCd: "AAPL", closePrice: 100 }, 110).price).toBe(110);
  expect(valuationQuote({ stockCd: "005930" }, 0).price).toBeUndefined();
});
