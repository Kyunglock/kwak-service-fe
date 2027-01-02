import { expect, test } from "vitest";
import type { PortfolioItemResponse } from "@/app/types";
import { forecastDividends } from "./forecastDividends";

test("최근 1년 월배당 전체를 합산하고 지급일과 통화, 현재 수량을 적용한다", () => {
  const rows = [
    { stockCd: "A", stockNmKo: "월배당", holdQty: 2, currency: "USD" },
    { stockCd: "B", holdQty: 1, currency: "KRW" },
    { stockCd: "C", holdQty: 0, currency: "KRW" },
    { stockCd: "D", holdQty: 1, currency: "USD" },
  ] as PortfolioItemResponse[];
  const history = {
    A: Array.from({ length: 12 }, (_, i) => ({
      stockCd: "A", exDate: "2026-" + String(i + 1).padStart(2, "0") + "-15", dividend: 1,
    })),
    B: ["2026-01-01", "2027-01-01", "2027-01-02"].map(paymentDt => ({
      stockCd: "B", exDate: "2026-12-28", paymentDt, dividend: 500,
    })),
    C: [{ stockCd: "C", exDate: "2026-12-01", dividend: 1000 }],
  };
  const result = forecastDividends(rows, history, (v, unit) => unit === "USD" ? v * 1400 : v, "2027-01-01");
  expect(result.total).toBe(34100);
  expect(result.months[0]).toBe(3300);
  expect(result.stocks[0]).toMatchObject({ name: "월배당", perShare: 12, fallback: true });
  expect(result.missing.map(s => s.code)).toEqual(["D"]);
});
