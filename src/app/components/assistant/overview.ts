import { domesticCode, tickerLabel } from "./stockLabel";
import api from "@/app/utils/apiClient";
import { getPortfolioDetail } from "@/app/services/portfolioService";
import { askMarketQuestion } from "@/app/services/marketQuestionService";
import type { OverviewContext, Turn } from "@/app/services/conversationService";
import type { PortfolioItemResponse } from "@/app/types";
import type { Point } from "./portfolioReview";

export type Rule = { question: string; intent: "PORTFOLIO_OVERVIEW" | "HOLDINGS_NEWS" | "MARKET_BRIEFING"
  | "STOCK_NEWS" | "DAY_NEWS" | "PERIOD_RETURN" | "DIVIDEND_SUMMARY" | "PERIOD_HIGH_LOW" | "MAX_DROP_DAY" | "MAX_GAIN_DAY" };
const compact = (text: string) => text.toLowerCase().replace(/[\s?？!.]+/g, "");
// 검토된 질문의 어미와 동의어만 일반화한다. 종목명·수치가 달라지면 적용하지 않는다.
const canonical = (text: string) => compact(text).replace(/(요즘|요새|근래)/g, "최근")
  .replace(/(내가가진|제가가진|들고있는|보유한)/g, "보유").replace(/(인가요|인가|일까)$/,"인가")
  .replace(/(알려주세요|알려줘|보여주세요|보여줘)$/,"알려줘").replace(/요$/, "");
export function approvedIntent(text: string, rules: Rule[]) {
  return rules.find(r => canonical(r.question) === canonical(text))?.intent;
}

export function period(text: string, fallback = 7) {
  const q = compact(text);
  const n = q.match(/(\d+)(일|주|개월)/);
  if (n) return Math.max(1, Math.min(365, Number(n[1]) * (n[2] === "주" ? 7 : n[2] === "개월" ? 30 : 1)));
  if (/한달|한개월/.test(q)) return 30;
  if (/일주일|한주/.test(q)) return 7;
  if (/오늘|하루/.test(q)) return 1;
  return fallback;
}

const timePrefix = /^(?:최근|지난)?(?:오늘|하루|일주일|한주|한달|한개월|\d+(?:일|주|개월))(?:간|동안|기준)?(?:으로|은|는)?/;
const portfolioPrefix = /^(?:내가?|제가?|우리)?(?:가진|보유(?:한|중인)?|들고있는|가지고있는|갖고있는)?(?:주식|종목|포트폴리오|계좌|포트)(?:들)?(?:종목들?)?(?:전체)?(?:이|가|은|는|의)?(?:중에서|중에|중)?/;
const reason = /^(?:왜|이유|원인|무슨일|관련뉴스|그종목뉴스|(?:하락|상승|급락|급등|오른|내린|떨어진|빠진|올라간)(?:한)?(?:이유|원인))/;

function namedHolding(q: string, holdings: Holding[]) {
  const names = holdings.flatMap(({ stockCd, stockNmKo }) => {
    const aliases = [stockCd, stockNmKo];
    if (/^GOOGL?$/.test(stockCd)) aliases.push("구글", "알파벳");
    return aliases.filter((name): name is string => !!name)
      .map(name => ({ name: compact(name), stockCd }));
  }).filter(r => r.name && q.startsWith(r.name)).sort((a,b) => b.name.length - a.name.length);
  const first = names[0];
  if (!first || names.some(r => r.name === first.name && r.stockCd !== first.stockCd)) return;
  return { focus: first.stockCd, rest: q.slice(first.name.length).replace(/^(은|는|이|가|도|의)/, "").replace(timePrefix, "") };
}

export function overviewIntent(text: string, previous?: OverviewContext, holdings: Holding[] = []): OverviewContext | undefined {
  const q = compact(text);
  if (/매수|매도|샀|팔았|거래기록|배당|매매|비중|미리보기|환차|투자했다면|최고가|최저가/.test(q)) return;
  const lead = q.replace(/^(그럼|그러면|그중에서|그중에|그중|거기서|이중에|그가운데|그건|그게|얘는|걔는)*/, "");
  const subject = lead.replace(timePrefix, "");
  const rest = subject.replace(portfolioPrefix, "");
  const whole = rest !== subject && !/^(주식|종목)(들)?(이|가|은|는)?(요즘|요새)?어때$/.test(subject);
  const days = period(text, whole ? 7 : previous?.days);
  const follow = rest.replace(timePrefix, "").replace(/^(요즘|요새|근래|최근|지금)/,"");
  const named = namedHolding(follow, holdings);
  if (follow.startsWith("왜")) {
    const explicit = namedHolding(follow.slice(1), holdings);
    if (explicit) return { days, focus: explicit.focus, purpose: "why" };
  }
  if (named && reason.test(named.rest)) return { days, focus: named.focus, purpose: "why" };
  if (named && (whole || previous || timePrefix.test(lead) || /최근|한달|일주일|\d+일/.test(q)) && /^(어때|어땠어|등락률|수익률|얼마나올랐어|얼마나떨어졌어|보여줘)?(은|는|요)?$/.test(named.rest))
    return { days, focus: named.focus, purpose: "stock" };
  if (!previous && !whole) return;
  if (previous && !whole && reason.test(follow)) return { ...previous, days, purpose: "why" };
  if (/뉴스|소식|이슈|있었던일|무슨일/.test(follow)) return;
  if (previous && !whole && timePrefix.test(lead) && /^(으로|으로는|도|어때|보여줘|은|는)?$/.test(follow)) {
    if (previous.focus && (previous.purpose === "stock" || previous.purpose === "why"))
      return { days, purpose: "stock", focus: previous.focus };
    return { days, purpose: previous.purpose };
  }
  if (reason.test(follow)) return;
  const ranked = /^(?:수익률이|등락률이)?(?:가장|제일|많이)/.test(follow);
  const condition = follow.replace(/^(?:가장|제일|많이|수익률이|등락률이|몇개가|몇종목이)*/, "");
  if (/^(떨어진|빠진|내린|하락한|떨어졌|빠졌|내렸|하락했|하락종목|하락주|하락만)/.test(condition))
    return { days, purpose: ranked ? "topLoss" : "losers" };
  if (/^(오른|상승한|올랐|상승했|상승종목|상승주|상승만)/.test(condition))
    return { days, purpose: ranked ? "topGain" : "gainers" };
  if (/^(안좋|나쁜|낮|못한|부진|별로|최악|꼴찌|최저)/.test(condition)) return { days, purpose: "worst" };
  if (/^(좋|잘한|잘나가|높|최고|1등)/.test(condition)) return { days, purpose: "best" };
  if (/^(?:전체|종목별|각종목별)?(?:수익률|등락률|변동률|등락폭|등락현황)/.test(follow))
    return { days, purpose: "returns" };
  if (whole && /^(?:전체|좀|전반적으로|잘|다)*(?:어때|어땠|어떻|괜찮|잘나가|어떤|상황|현황|근황|요약|흐름|상태|성적|성과|종합|분석|브리핑|점검)/.test(follow))
    return { days, purpose: "overview" };
}

type Holding = Pick<PortfolioItemResponse, "stockCd" | "holdQty" | "currency" | "stockNmKo">;
const percent = (value: number) => (value > 0 ? "+" : "") + value.toFixed(2) + "%";

export function movements(positions: Holding[], prices: Point[], today: string, days: number) {
  const cutoff = new Date(Date.parse(today) - days * 86400000).toISOString().slice(0, 10);
  return positions.flatMap(p => {
    const points = prices.filter(v => v.stockCd === p.stockCd && v.close > 0 && v.date <= today)
      .sort((a, b) => a.date.localeCompare(b.date));
    const last = points[points.length - 1];
    const first = days === 1 ? points[points.length - 2] : points.filter(v => v.date <= cutoff).pop();
    if (!last || !first || first.date >= last.date || (Date.parse(today) - Date.parse(last.date)) > 7 * 86400000
        || (days > 1 && Date.parse(cutoff) - Date.parse(first.date) > 7 * 86400000)) return [];
    const start = first.close * p.holdQty;
    const end = last.close * p.holdQty;
    return [{ ...p, start, end, pct: (end / start - 1) * 100, from: first.date, to: last.date }];
  }).sort((a, b) => b.pct - a.pct);
}

// 방향은 이번 질문에서만 읽는다. 저장된 문맥의 종목·기간으로 가격을 다시 확인한다.
export function priceCorrection(question: string, pct: number) {
  const q = compact(question);
  if (/안올|안오르|안떨|안내려|안빠|못올|않|덜|못했/.test(q)) return;
  const down = /하락|급락|폭락|떨어|내렸|내려|내린|빠졌|빠진|빠져|빠지|밀렸|약세/.test(q);
  const up = /상승|급등|폭등|올랐|올라|오른|오르|뛰었|강세/.test(q);
  if (up === down || (down && pct < 0) || (up && pct > 0)) return;
  if (pct === 0) return "두 종가가 같아 보합이었어요.";
  const size = Math.abs(pct) < 0.005 ? "0.01% 미만" : Math.abs(pct).toFixed(2) + "%";
  return pct > 0 ? "하락하지 않았어요. 이 기간에는 " + size + " 상승했어요."
    : "상승하지 않았어요. 이 기간에는 " + size + " 하락했어요.";
}

type Result = Pick<Turn, "answer" | "sources" | "context" | "failed">;
export async function overview(id: number, context: OverviewContext, question = ""): Promise<Result> {
  const { days, purpose, focus } = context;
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });
  const holdings: Holding[] = (await getPortfolioDetail(id)).data.data.positions;
  const positions = holdings.filter(p => p.holdQty > 0);
  if (!positions.length) return { answer: "선택한 포트폴리오에 보유 중인 종목이 없어요.", failed: true };
  if (purpose === "why" && (!focus || !positions.some(p => p.stockCd === focus)))
    return { answer: "어떤 종목이 궁금하세요? ‘그중 제일 안 좋은 건?’처럼 먼저 골라 주세요.", context, failed: true };
  const points: Point[] = [];
  for (let i = 0; i < positions.length; i += 50) {
    const codes = positions.slice(i, i + 50).map(p => p.stockCd).join(",");
    const res = await api.get<{ data: Point[] }>("/api/v1/stocks/price/history/batch", { params: { codes, years: days > 350 ? 2 : 1 } });
    points.push(...res.data.data);
  }
  const rows = movements(positions, points, today, days);
  if (!rows.length) return { answer: "비교할 기간의 종가가 부족해요. 다른 기간으로 확인해 주세요.", context, failed: true };
  const label = days === 1 ? "최근 두 거래일" : "최근 " + days + "일";
  if (purpose === "why") {
    const target = rows.find(r => r.stockCd === focus);
    if (!target) return { answer: focus + "의 비교 종가가 부족해 등락을 확인할 수 없어요.", context, failed: true };
    const correction = priceCorrection(question, target.pct);
    const range = target.from + " → " + target.to;
    if (correction) {
      const peer = rows.find(r => r.stockCd !== focus && r.from === target.from && r.to === target.to && r.pct !== target.pct);
      const comparison = peer ? "\n같은 기간 " + peer.stockCd + "의 등락률은 " + percent(peer.pct) + "입니다." : "";
      return { answer: focus + " · " + label + " (" + range + ")\n" + correction + comparison, context };
    }
    const summary = focus + " · " + label + " 관련 소식\n종가 기준 " + percent(target.pct) + " (" + range + ")";
    try {
      const news = (await askMarketQuestion(focus + " 최근 " + days + "일 뉴스와 주요 이슈 알려줘")).data.data;
      return { answer: summary + "\n등락의 직접 원인으로 확인된 내용은 아닙니다.\n\n" + news.answer,
        sources: news.sources, context, failed: !!news.followUp || news.questionType === "UNKNOWN" };
    } catch {
      return { answer: summary + "\n관련 뉴스를 불러오지 못했어요.", context, failed: true };
    }
  }
  const all = purpose === "overview" || purpose === "returns";
  const rising = purpose === "gainers" || purpose === "topGain";
  const falling = purpose === "losers" || purpose === "topLoss";
  const ranked = purpose === "best" || purpose === "worst" || purpose === "topGain" || purpose === "topLoss";
  const candidates = rows.filter(r => purpose === "stock" ? r.stockCd === focus : rising ? r.pct > 0 : falling ? r.pct < 0 : true);
  const lowest = purpose === "worst" || purpose === "topLoss";
  const extreme = candidates[lowest ? candidates.length - 1 : 0];
  const selected = ranked ? candidates.filter(r => r.pct === extreme.pct) : candidates;
  const next = { ...context, focus: selected.length === 1 ? selected[0].stockCd : undefined };
  if (purpose === "stock" && !selected.length)
    return { answer: focus + "의 비교 종가가 부족해 등락을 확인할 수 없어요.", context, failed: true };
  const lines = [purpose === "stock" ? label + " · " + focus + " 등락률" : label + " · 보유 종목 " + rows.length + "개 분석"];
  if (days === 1) lines.push("실시간 시세가 아닌 최근 저장된 종가를 비교했어요.");
  if (all) {
    const up = rows.filter(r => r.pct > 0).length;
    const down = rows.filter(r => r.pct < 0).length;
    lines.push("상승 " + up + " · 하락 " + down + " · 보합 " + (rows.length - up - down));
    for (const currency of new Set(rows.map(r => r.currency))) {
      const group = rows.filter(r => r.currency === currency);
      const base = group.reduce((s, r) => s + r.start, 0);
      const end = group.reduce((s, r) => s + r.end, 0);
      lines.push(currency + " 보유분 등락률 " + percent((end / base - 1) * 100));
    }
  } else if (!selected.length) {
    lines.push("분석한 종목 중 " + (rising ? "상승" : "하락") + "한 종목은 없어요.");
  } else if (ranked) {
    lines.push((lowest ? "등락률이 가장 낮은 종목" : "등락률이 가장 높은 종목")
      + (selected.length > 1 ? " · 공동 " + selected.length + "개" : ""));
  } else if (rising || falling) {
    lines.push((rising ? "상승" : "하락") + " 종목 " + selected.length + "개");
  }
  lines.push("");
  for (const r of selected) {
    const label = domesticCode(r.stockCd) ? tickerLabel(r) : (r.stockNmKo ? r.stockNmKo + " · " : "") + r.stockCd;
    lines.push(label + "  " + percent(r.pct)
      + "  (" + r.from + " → " + r.to + ")");
  }
  if (purpose !== "stock" && positions.length > rows.length) lines.push("종가 부족으로 제외: " + positions.filter(p => !rows.some(r => r.stockCd === p.stockCd)).map(tickerLabel).join(", "));
  lines.push("\n현재 보유 수량과 종가 기준입니다. 기간 중 매매·배당·환율 변동은 제외했습니다.");
  if (purpose !== "overview") return { answer: lines.join("\n"), context: next };
  try {
    const news = (await askMarketQuestion("보유 종목 하루 뉴스", null, id)).data.data;
    lines.push("\n최근 24시간 주요 소식 · 등락 원인으로 단정할 수 없습니다.", news.answer);
    return { answer: lines.join("\n"), context: next, sources: news.sources };
  } catch {
    return { answer: lines.join("\n") + "\n\n최근 뉴스를 불러오지 못했어요.", context: next };
  }
}
