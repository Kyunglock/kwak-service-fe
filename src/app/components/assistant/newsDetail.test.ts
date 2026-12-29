import { expect, it } from "vitest";
import { detailRequest, newsFromTurn, newsQuery } from "./newsDetail";

const group = { query: "보유 종목 하루 뉴스", holdings: true };
const stocks = [{ stockCd: "GOOGL", stockNmKo: "알파벳" }, { stockCd: "QQQ" }];
it.each(["자세히 알려줘", "더 자세하게 설명해줘", "뉴스 자세하게 질문하기", "그 기사 좀 더 자세히 알려주세요", "상세히"])("%s", text => {
  expect(detailRequest(text, group, stocks)).toEqual({ ...group, detailed: true });
});
it.each(["GOOGL만 더 자세히", "구글 뉴스 자세히 알려줘", "알파벳은 상세하게 설명해줘"])("%s", text => {
  expect(detailRequest(text, group, stocks)?.ticker).toBe("GOOGL");
});
it.each(["테슬라 뉴스 자세히 알려줘", "애플 2주 매수", "어제 미장 뉴스", "배당 자세히", "QQQ 지난달 뉴스 자세히"])("새 질문 %s", text => {
  expect(detailRequest(text, group, stocks)).toBeUndefined();
});
it("이전 대화의 단일 종목 및 기간을 복원한다", () => {
  const last = newsFromTurn({ question: "어제 뉴스", intent: "DAY_NEWS", answer: "요약",
    news: { query: "AAPL 어제 뉴스", holdings: false } });
  expect(detailRequest("더 자세히", last, stocks)).toEqual({ query: "AAPL 어제 뉴스", holdings: false, detailed: true });
  expect(detailRequest("더 자세히", undefined, stocks)).toBeUndefined();
});
it("종목 확인에 네라고 답한 뒤에도 자세히 볼 질문을 만든다", () => {
  const asked = { awaiting: "STOCK_CONFIRM" as const, questionType: "DAY_NEWS", stockName: "애플사", periodHint: "어제", candidateStockCd: "AAPL" };
  expect(newsQuery("네", asked)).toEqual({ query: "AAPL 어제 뉴스" });
  expect(newsQuery("애플 어제 뉴스", null)).toEqual({ query: "애플 어제 뉴스" });
});
