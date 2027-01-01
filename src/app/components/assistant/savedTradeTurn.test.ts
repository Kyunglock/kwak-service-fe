import { expect, test } from "vitest";
import { savedTradeTurn } from "./savedTradeTurn";

test("일부 실패한 거래의 확정 내역에는 성공한 행만 표시한다", () => {
  const item = { lineNo: 1, stockCd: "005930.KS", transType: "SELL" as const, transDt: "2026-12-30", qty: 3, price: 72000, currency: "KRW" };
  const row = { lineNo: 1, stockCd: item.stockCd, saved: true, transId: 12, message: null };
  const failed = { ...row, lineNo: 2, saved: false, stockCd: "TSLA" };
  const turn = savedTradeTurn({ savedCount: 1, failedCount: 1, results: [row, failed] },
    [item, { ...item, lineNo: 2, stockCd: "TSLA" }], new Map([[1, "삼성전자"]]));
  expect(turn?.question).toBe("삼성전자 3주 매도");
  expect(turn?.answer).toContain("2026-12-30 · 삼성전자 3주 매도 · 주당 72,000원");
  expect(turn?.answer).not.toContain("TSLA");
  expect(savedTradeTurn({ savedCount: 0, failedCount: 1, results: [failed] }, [item], new Map())).toBeUndefined();
});
