import { describe, expect, it } from "vitest";
import { approvedIntent, movements, overviewIntent } from "./overview";

describe("보유 종목 분석", () => {
  it.each(["내가 가진 종목들 요새 어때?", "내 포트폴리오 종목들 요새 어때?", "보유 종목 요새 어때?", "내 계좌 근황은?"])("%s", q => {
    expect(overviewIntent(q)).toEqual({ days: 7, purpose: "overview" });
  });
  it.each(["보유 종목 하루 뉴스", "애플 요새 어때?", "애플 2주 매수", "내 매매 습관은 어때?", "내 포트폴리오 배당 분석"])("다른 의도 유지 %s", q => {
    expect(overviewIntent(q)).toBeUndefined();
  });
  it("기간, 순위, 선택 종목을 이어간다", () => {
    const prev = overviewIntent("내 계좌 최근 30일 요약");
    const next = overviewIntent("그중에 제일 안 좋은 건?", prev);
    expect(next).toEqual({ purpose: "worst", days: 30 });
    expect(overviewIntent("왜 떨어졌어?", { ...next!, focus: "QQQ" })).toEqual({ purpose: "why", days: 30, focus: "QQQ" });
    expect(overviewIntent("왜 떨어졌어?")).toBeUndefined();
  });
  it("등락률 순으로 정렬하고 기준가가 없는 종목은 제외한다", () => {
    const positions = ["A", "B", "C"].map(stockCd => ({ stockCd, currency: "USD", holdQty: 2 }));
    const prices = positions.flatMap(({ stockCd }, i) => [
      { stockCd, date: "2026-12-18", close: i === 2 ? 0 : 100 },
      { stockCd, date: "2026-12-24", close: i ? 120 : 90 },
    ]);
    const rows = movements(positions, prices, "2026-12-26", 7);
    expect(rows.map(r => r.stockCd)).toEqual(["B", "A"]);
    expect(rows[1].pct).toBeCloseTo(-10);
  });
  it("검토된 예시와 동의어를 연결하되 다른 종목은 바꾸지 않는다", () => {
    const rules = [{ question: "내가 가진 종목 요새 알려줘", intent: "PORTFOLIO_OVERVIEW" as const }];
    expect(approvedIntent("보유 종목 요즘 알려주세요", rules)).toBe("PORTFOLIO_OVERVIEW");
    expect(approvedIntent("테슬라 요즘 알려주세요", rules)).toBeUndefined();
  });
});
