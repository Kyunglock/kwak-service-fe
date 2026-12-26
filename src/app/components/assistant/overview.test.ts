import { describe, expect, it } from "vitest";
import { approvedIntent, movements, overviewIntent, priceCorrection } from "./overview";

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

describe("후속 질문의 등락 전제 확인", () => {
  it.each(["왜 떨어졌어?", "하락 이유는?", "왜 빠졌어?", "왜 내렸지?", "떨어진 이유 알려줘"])("%s", q => {
    expect(overviewIntent(q, { days: 7, purpose: "worst", focus: "QQQ" })?.purpose).toBe("why");
    expect(priceCorrection(q, 0.4337)).toContain("0.43% 상승");
    expect(priceCorrection(q, -1)).toBeUndefined();
  });
  it("반대 방향과 보합도 정정한다", () => {
    expect(priceCorrection("왜 올랐어?", -2)).toContain("2.00% 하락");
    expect(priceCorrection("왜 올랐어?", 0)).toContain("보합");
    expect(priceCorrection("왜 하락했어?", 0)).toContain("보합");
  });
  it.each(["관련 뉴스", "왜 덜 올랐어?", "왜 안 올랐어?", "왜 오르지 않았어?"])("방향을 단정하지 않는다 %s", q => {
    expect(priceCorrection(q, -1)).toBeUndefined();
  });
});

describe("보유 종목의 범위와 기간", () => {
  const positions = ["GOOGL", "QQQ"].map(stockCd => ({ stockCd, holdQty: 1, currency: "USD" }));
  const prev = { purpose: "best" as const, focus: "GOOGL", days: 14 };
  it.each([
    ["최근 2주 동안 내 주식 어때?", 14, "overview"],
    ["오늘 내 주식은 어때?", 1, "overview"],
    ["내 포트폴리오 최근 한 달 수익률은?", 30, "returns"],
    ["내 보유 종목 최근 7일 등락률은?", 7, "returns"],
    ["내 종목 중 제일 많이 오른 건?", 7, "topGain"],
    ["내 주식 중 몇 개가 올랐어?", 7, "gainers"],
    ["보유 종목 중 하락 종목만 보여줘", 7, "losers"],
  ] as const)("%s", (text, days, purpose) => {
    expect(overviewIntent(text)).toEqual({ days, purpose });
  });
  it.each([
    ["그중에 제일 안 좋은 건?", "worst"], ["그중 가장 많이 떨어진 종목은?", "topLoss"],
    ["그중 가장 많이 오른 건?", "topGain"], ["오른 종목만", "gainers"],
    ["하락 종목만 보여줘", "losers"], ["그럼 수익률이 제일 높은 건?", "best"],
  ])("%s", (text, purpose) => expect(overviewIntent(text, prev)).toEqual({ days: 14, purpose }));
  it("종목 전환 후 기간 변경과 이유 질문에 동일 종목을 유지한다", () => {
    const stock = overviewIntent("QQQ는?", prev, positions);
    expect(stock).toEqual({ days: 14, focus: "QQQ", purpose: "stock" });
    const month = overviewIntent("한 달은?", stock, positions);
    expect(month).toEqual({ days: 30, focus: "QQQ", purpose: "stock" });
    expect(overviewIntent("왜 떨어졌어?", month, positions)?.focus).toBe("QQQ");
    expect(overviewIntent("구글은 왜 떨어졌어?", month, positions)?.focus).toBe("GOOGL");
  });
  it.each(["QQQ 2주 매수 500달러", "애플 올해 수익률 알려줘", "QQQ 배당 이력", "어제 미장 어땠어?", "보유 종목 하루 뉴스", "오늘 저녁 뭐 먹지?"])("기존 분류 유지 %s",
    text => expect(overviewIntent(text, prev, positions)).toBeUndefined());
});
