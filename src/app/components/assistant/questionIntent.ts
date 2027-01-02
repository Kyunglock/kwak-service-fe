import type { Turn } from "@/app/services/conversationService";

export function guideFor(turn: Turn) {
  if (turn.followUp || turn.intent === "FAILED") return;
  if (/이렇게 물어봐 주세요|이 질문은 아직 지원하지 않아요|아직 답할 수 있는 질문이 아니에요/.test(turn.answer)) {
    return { question: turn.question, scope: turn.scope };
  }
}

/**
 * AiAssistant 입력이 "매매기록"인지 "시황 질문"인지 1차로 가른다.
 *
 * FE 규칙 기반 라우팅을 쓰는 이유: 질문 유형이 고정돼 있어 자유 NLU가 아니라
 * 사실상 닫힌 집합의 커맨드 매칭에 가깝다. BE에서 LLM으로 먼저 분류하면
 * 모든 요청에 판단용 LLM 호출이 하나 더 붙어 지연이 늘고, 숫자·종목명이 섞인
 * 질문을 매매추출 프롬프트가 오인해 엉뚱한 매매 초안을 보여줄 위험도 있다.
 *
 * 여기서 걸러지지 않은 애매한 문장은 BE 의도추출 프롬프트가 2차 안전망으로
 * "UNKNOWN" 처리한다 — 오탐이 있어도 사용자에게 이상한 결과가 나가지 않는다.
 */

export function isHoldingsNewsQuestion(text: string): boolean {
  const q = text.replace(/\s/g, "").replace(/보유종(?=하루뉴스)/, "보유종목");
  return /(?:(?:내가?|제가?)?(?:가진|보유(?:한|중인)?|들고있는|갖고있는|가지고있는)|내|제)(?:종목|주식|포트폴리오)/.test(q)
    && /있었던일|무슨일|뉴스|소식|이슈|브리핑|하루요약|24시간요약/.test(q)
    && !/지난주|이번주|주간|한달|개월|일주일/.test(q);
}

// 종목을 선택한 상태에서도 시장 전체 질문에는 종목명을 붙이지 않는다.
export function isMarketBriefingQuestion(text: string): boolean {
  return /^(?:(?:어제나오늘|어제|오늘)(?:밤)?)?(?:미장|미국(?:장|시장|증시|주식시장)|뉴욕증시)(?:은|는|이|가)?(?:오늘|어제)?(?:어때|어땠|어떻|어떤|어땟|요약|시황|브리핑|상황|분위기|흐름|마감|알려|정리|무슨일|뉴스)/.test(
    text.replace(/\s/g, ""),
  );
}

// 질문에서 직접 지목한 알파벳 주식은 선택된 분석 대상보다 우선한다.
export function mentionsAlphabet(text: string): boolean {
  return /구글|규글|알파벳|\b(?:google|googl?)\b/i.test(text);
}

const QUESTION_TRIGGERS: RegExp[] = [
  // MAX_DROP_DAY / MAX_GAIN_DAY
  /(가장|제일)\s*(많이)?\s*(하락|떨어진|빠진)/,
  /(가장|제일)\s*(많이)?\s*(오른|상승한)/,
  // PERIOD_RETURN
  /수익률/,
  // PERIOD_HIGH_LOW
  /최고가|최저가|고점|저점/,
  // DIVIDEND_SUMMARY
  /배당.*(얼마|언제|이력|줬)/,
  // DAY_NEWS — "애플 어제 무슨 일 있었어?", "테슬라 왜 떨어졌어?", "엔비디아 오늘 뉴스"
  /(무슨|어떤)\s*일/,
  /왜.{0,12}(올랐|올라|오른|상승|떨어졌|떨어져|떨어진|내렸|내려|빠졌|빠진|하락|급등|급락|폭등|폭락)/,
  /소식|뉴스|이슈/,
  // STOCK_NEWS — "엔비디아 요즘 어때?", "애플 이번 주 어땠어?", "테슬라 최근 분위기"
  // "요즘"만으로는 잡지 않는다 — "요즘 애플 좀 샀어" 같은 기록 문장이 질문으로 샌다.
  /(요즘|요새|최근|근래).{0,12}(어때|어땠|어떻|어떤가|괜찮|분위기|흐름|상황|움직임)/,
  /(이번|지난)\s*주.{0,12}(어때|어땠|어떻|분위기|흐름|상황|움직임)/,
];

/**
 * "N주 … 샀어/매도" 처럼 수량과 매매 동사가 함께 있으면 매매기록이다.
 * "뉴스 보고 애플 10주 샀어" 같은 문장이 소식 트리거에 걸려 질문으로 새지 않게 한다.
 */
const TRADE_QTY = /\d[\d,.]*\s*주/;
const TRADE_VERB = /샀|사다|매수|매도|팔았|팔아|팔다/;

export function looksLikeTrade(text: string): boolean {
  return TRADE_QTY.test(text) && TRADE_VERB.test(text);
}

export function isPositionSync(text: string): boolean {
  const s = text.replace(/\s+/g, "");
  if (!/\d주(?!일)/.test(s) || /어때|얼마|수익률|전망|분석|뉴스|할까|하면|[?？]/.test(s)) return false;
  return /주(?:를|가|는)?(?:보유|가지고있|갖고있|들고있|남았|남아)|맞춰|맞추|동기화|싱크|잔고|잔량|보유수량/.test(s)
    || /현재|보유/.test(s) && /평단|평균/.test(s);
}

export function detectQuestionIntent(text: string): boolean {
  if (looksLikeTrade(text)) return false;
  if (/^(?:구글|규글|google|googl?)\s*[?？!]*$/i.test(text.trim())) return true;
  if (mentionsAlphabet(text) && /(어때|어땠|어땟|어떤가)/.test(text)) return true;
  return isHoldingsNewsQuestion(text) || isMarketBriefingQuestion(text) || QUESTION_TRIGGERS.some((re) => re.test(text));
}

/**
 * 입력을 어느 경로로 보낼지 정한다.
 * 되묻기에 답하는 중(hasFollowUp)이면 "어제", "애플" 같은 짧은 답도 질문 경로로 보낸다 —
 * 트리거에 안 걸려 매매기록으로 새면 "매매 내역을 찾지 못했다"가 뜬다.
 * 단, 매매기록 문장이면 사용자가 하던 이야기를 접고 기록하려는 것으로 본다.
 */
export function routeInput(input: {
  text: string;
  hasFollowUp: boolean;
}): "question" | "trade" | "ambiguous" {
  if (isPositionSync(input.text) || looksLikeTrade(input.text)) return "trade";
  if (input.hasFollowUp) return "question";
  if (detectQuestionIntent(input.text)) return "question";
  // 수량·가격만 적은 기록과 짧은 매매 문장도 기존 초안 경로로 보낸다.
  if (TRADE_QTY.test(input.text) || /샀|팔았|매수했|매도했|\d.*(?:매수|매도)|(?:매수|매도).*\d/i.test(input.text)) {
    return "trade";
  }
  return "ambiguous";
}

/**
 * 매매기록 경로에서 0건이 나왔을 때, 입력이 애초에 질문이었는지 가늠한다.
 * 질문 트리거에는 안 걸렸지만 물음표나 의문 표현이 있으면 "매매 내역을 찾지 못했다"
 * 대신 지원하는 질문 예시를 보여 준다.
 */
const QUESTION_LIKE = /[?？]|왜|뭐|무엇|무슨|어때|어땠|알려|언제|얼마|어떻게|궁금|있었어|있었나/;

export function looksLikeQuestion(text: string): boolean {
  return QUESTION_LIKE.test(text);
}

export function isDividendAnalysisQuestion(text: string): boolean {
  return /배당.*(분석|예상|내역|얼마|많은|보여)|예상.*배당/.test(text);
}
