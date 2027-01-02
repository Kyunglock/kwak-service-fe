import { describe, expect, it } from "vitest";
import { isPositionSync, detectQuestionIntent, isHoldingsNewsQuestion, looksLikeQuestion, routeInput } from "./questionIntent";

// 매매기록 예문(AiAssistant.tsx 의 EXAMPLES 앞 3개)이 질문으로 오탐되지 않는 것이
// 이 테스트의 핵심이다 — 오탐되면 매매기록을 입력했는데 시황 질문 경로로 새서
// 포트폴리오 확인 없이 처리되거나 엉뚱한 답이 나간다.
describe("detectQuestionIntent", () => {
  it.each(["어제 미장어땠어?", "오늘 미장 어땠어?", "미국 증시 오늘 요약해줘", "어제나 오늘 미장어땠어?"])(
    "%s 질문을 포트폴리오 없이 시황 경로로 보낸다",
    (text) => expect(routeInput({ text, hasFollowUp: false })).toBe("question"),
  );

  it.each(["구글", "규글?", "어제 규글 어땠어?", "어제 구글 어땠어?", "구글은 어제 어땠어?", "구글 어때?", "GOOGL 어제 어땠어?"])(
    "%s를 시황 질문으로 보낸다",
    (text) => expect(routeInput({ text, hasFollowUp: false })).toBe("question"),
  );

  it.each(["내가 가진 종목들 하루사이에 있었던 일 알려줘", "보유 종목 하루 뉴스", "보유종하루뉴스", "내 주식 24시간 소식"])(
    "%s는 보유 종목 뉴스 질문이다",
    (text) => expect(isHoldingsNewsQuestion(text)).toBe(true),
  );

  it("구글 매매 기록은 매매 경로를 유지한다", () => {
    expect(routeInput({ text: "어제 구글 2주 샀어", hasFollowUp: false })).toBe("trade");
  });

  it("미장 매매 기록은 브리핑으로 처리하지 않는다", () => {
    expect(detectQuestionIntent("오늘 미장에서 애플 2주 샀어")).toBe(false);
  });

  it("매매기록 예문은 질문으로 오탐하지 않는다", () => {
    expect(detectQuestionIntent("어제 애플 10주를 230달러에 샀어")).toBe(false);
    expect(detectQuestionIntent("삼성전자 5주 71,000원에 매도했어")).toBe(false);
    expect(detectQuestionIntent("엔비디아 2주 매수, 단가는 180.5")).toBe(false);
  });

  it("MAX_DROP_DAY / MAX_GAIN_DAY 트리거 문구를 감지한다", () => {
    expect(detectQuestionIntent("올해 애플 가장 많이 하락했던 날 무슨 일이 있었는지")).toBe(true);
    expect(detectQuestionIntent("테슬라 가장 떨어진 날이 언제야")).toBe(true);
    expect(detectQuestionIntent("삼성전자 최근 3개월 중 제일 오른 날")).toBe(true);
    expect(detectQuestionIntent("엔비디아 가장 많이 상승한 날")).toBe(true);
  });

  it("PERIOD_RETURN 트리거 문구를 감지한다", () => {
    expect(detectQuestionIntent("테슬라 올해 수익률 얼마야?")).toBe(true);
  });

  it("PERIOD_HIGH_LOW 트리거 문구를 감지한다", () => {
    expect(detectQuestionIntent("엔비디아 올해 최고가가 언제였어")).toBe(true);
    expect(detectQuestionIntent("애플 최저가는 얼마였어")).toBe(true);
    expect(detectQuestionIntent("삼성전자 고점 저점 알려줘")).toBe(true);
  });

  it("DIVIDEND_SUMMARY 트리거 문구를 감지한다", () => {
    expect(detectQuestionIntent("코카콜라 최근 배당 얼마씩 줬어")).toBe(true);
    expect(detectQuestionIntent("애플 배당 이력 알려줘")).toBe(true);
  });

  it("DAY_NEWS 트리거 문구를 감지한다", () => {
    expect(detectQuestionIntent("애플 어제 무슨일이 있었어?")).toBe(true);
    expect(detectQuestionIntent("애플 어제 무슨 일 있었어?")).toBe(true);
    expect(detectQuestionIntent("테슬라 12월 15일에 왜 떨어졌어")).toBe(true);
    expect(detectQuestionIntent("엔비디아 오늘 왜 이렇게 많이 올랐어")).toBe(true);
    expect(detectQuestionIntent("삼성전자 지난 금요일 급락 이유가 뭐야, 왜 급락했지")).toBe(true);
    expect(detectQuestionIntent("마이크로소프트 오늘 뉴스 알려줘")).toBe(true);
    expect(detectQuestionIntent("코카콜라 그제 소식")).toBe(true);
  });

  it("STOCK_NEWS(최근 소식) 트리거 문구를 감지한다", () => {
    expect(detectQuestionIntent("엔비디아 요즘 무슨 일 있어?")).toBe(true);
    expect(detectQuestionIntent("애플 이번 주 뉴스 알려줘")).toBe(true);
    expect(detectQuestionIntent("엔비디아 요즘 어때?")).toBe(true);
    expect(detectQuestionIntent("테슬라 최근 분위기 어떤가")).toBe(true);
    expect(detectQuestionIntent("애플 이번 주 어땠어")).toBe(true);
    expect(detectQuestionIntent("마이크로소프트 지난주 흐름 알려줘")).toBe(true);
  });

  it("요즘·이번 주가 들어간 매매기록은 질문으로 보지 않는다", () => {
    expect(detectQuestionIntent("요즘 애플 좀 샀어")).toBe(false);
    expect(detectQuestionIntent("이번 주에 테슬라 3주 팔았어")).toBe(false);
    expect(detectQuestionIntent("최근에 엔비디아 2주 매수했고 상황 보는 중")).toBe(false);
  });

  it("수량과 매매 동사가 있으면 소식 트리거가 있어도 매매기록이다", () => {
    expect(detectQuestionIntent("뉴스 보고 애플 10주 샀어")).toBe(false);
    expect(detectQuestionIntent("무슨 일인지 몰라서 테슬라 3주 팔았어")).toBe(false);
    expect(detectQuestionIntent("어제 애플 1,000주 매수")).toBe(false);
  });

  it("트리거 문구가 전혀 없으면 false", () => {
    expect(detectQuestionIntent("안녕하세요")).toBe(false);
    expect(detectQuestionIntent("")).toBe(false);
  });
});

describe("looksLikeQuestion", () => {
  it("물음표나 의문 표현이 있으면 질문처럼 본다", () => {
    expect(looksLikeQuestion("오늘 날씨 어때")).toBe(true);
    expect(looksLikeQuestion("애플 주가 전망은?")).toBe(true);
    expect(looksLikeQuestion("테슬라 실적 언제 나와")).toBe(true);
  });

  it("매매기록 예문은 질문처럼 보지 않는다", () => {
    expect(looksLikeQuestion("어제 애플 10주를 230달러에 샀어")).toBe(false);
    expect(looksLikeQuestion("삼성전자 5주 71,000원에 매도했어")).toBe(false);
    expect(looksLikeQuestion("엔비디아 2주 매수, 단가는 180.5")).toBe(false);
  });
});

describe("routeInput", () => {
  const route = (text: string, hasFollowUp = false) =>
    routeInput({ text, hasFollowUp });

  it("되묻기에 답하는 중이면 짧은 답도 질문 경로로 보낸다", () => {
    expect(route("어제", true)).toBe("question");
    expect(route("애플", true)).toBe("question");
    expect(route("최근 3개월", true)).toBe("question");
  });

  it("되묻기 중이어도 매매기록 문장은 매매기록으로 보낸다", () => {
    expect(route("어제 애플 10주를 230달러에 샀어", true)).toBe("trade");
  });

  it("되묻기 중이 아니면 기존 트리거 판단을 따른다", () => {
    expect(route("어제")).toBe("ambiguous");
    expect(route("애플 올해 얼마나 벌었을까")).toBe("ambiguous");
    expect(route("저녁 메뉴 추천해줘")).toBe("ambiguous");
    expect(route("애플 10주 200달러")).toBe("trade");
    expect(route("테슬라 좀 샀어")).toBe("trade");
    expect(route("애플 어제 무슨 일 있었어?")).toBe("question");
    expect(route("엔비디아 2주 매수, 단가는 180.5")).toBe("trade");
  });
});

it("계좌 잔고 입력은 되묻기 중에도 매매 초안으로 보낸다", () => {
  for (const text of ["현재 내 계좌에 구글 알파벳A 주식152주 가지고 있고 현재 매입평균가는 274달러야 12월 31일에 매수했어",
    "GOOGL 152주 평단 274달러로 맞춰줘", "구글 현재 50주 남았어"]) {
    expect(isPositionSync(text)).toBe(true);
    expect(routeInput({ text, hasFollowUp: true })).toBe("trade");
  }
  expect(isPositionSync("구글 152주 274달러에 매수했어")).toBe(false);
  expect(isPositionSync("구글 152주 보유 중인데 수익률은?")).toBe(false);
});
