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

export function overviewIntent(text: string, previous?: OverviewContext): OverviewContext | undefined {
  const q = compact(text);
  if (/매수|매도|샀|팔았|거래기록/.test(q)) return;
  const portfolio = /^(?:내가?|제가?|우리)?(?:(?:가진|보유(?:한|중인)?|들고있는|가지고있는|갖고있는)?(?:주식|종목|포트폴리오|계좌|포트))(?:들)?(?:종목들?)?(?:전체)?(?:이|가|은|는|의)?/;
  const rest = q.replace(portfolio, "");
  const whole = rest !== q && !/^(주식|종목)(들)?(이|가|은|는)?(요즘|요새)?어때$/.test(q);
  if (whole && /^(?:요즘|요새|근래|최근|지금|오늘|하루|일주일|한달|\d+(?:일|주|개월)|동안|간|전체|좀|전반적으로|잘|다)*(?:어때|어땠|어떻|괜찮|잘나가|어떤|상황|현황|근황|요약|흐름|상태|성적|성과|종합|분석|브리핑|점검)/.test(rest)
      && !/뉴스|소식|배당|매매|비중|미리보기/.test(rest)) {
    return { days: period(text), purpose: "overview" };
  }
  if (!previous && !whole) return;
  const follow = (whole ? rest : q).replace(/^(그럼|그중에서|그중에|그중|거기서|이중에|그가운데|그건|그게|얘는|걔는)*/, "");
  const days = period(text, previous?.days);
  if (/^(?:최근|한달|일주일|\d+(?:일|주|개월)|동안|간|가장|제일|많이|수익률이)*(?:안좋|나쁜|낮|못한|부진|별로|빠진|떨어진|하락한|손해|최악|꼴찌|최저)/.test(follow))
    return { days, purpose: "worst" };
  if (/^(?:최근|한달|일주일|\d+(?:일|주|개월)|동안|간|가장|제일|많이|수익률이)*(?:좋|잘한|잘나가|높|오른|상승한|최고|1등)/.test(follow))
    return { days, purpose: "best" };
  if (previous && /^(왜|이유|원인|무슨일|관련뉴스|그종목뉴스)/.test(follow))
    return { ...previous, days, purpose: "why" };
  if (previous && /^(최근)?(한달|일주일|하루|오늘|\d+(일|주|개월))(간|동안|기준)?(은|는|으로|으로는|도|어때|보여줘)*$/.test(follow))
    return { days, purpose: previous.purpose === "why" ? "overview" : previous.purpose };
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

type Result = Pick<Turn, "answer" | "sources" | "context" | "failed">;
export async function overview(id: number, context: OverviewContext): Promise<Result> {
  const { days, purpose, focus } = context;
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });
  const holdings: Holding[] = (await getPortfolioDetail(id)).data.data.positions;
  const positions = holdings.filter(p => p.holdQty > 0);
  if (!positions.length) return { answer: "선택한 포트폴리오에 보유 중인 종목이 없어요.", failed: true };
  if (purpose === "why") {
    if (!focus || !positions.some(p => p.stockCd === focus))
      return { answer: "어떤 종목의 이유가 궁금하세요? ‘그중 제일 많이 떨어진 종목은?’처럼 먼저 골라 주세요.", context, failed: true };
    const news = (await askMarketQuestion(focus + " 최근 " + days + "일 뉴스와 주요 이슈 알려줘")).data.data;
    return { answer: focus + " · 최근 " + days + "일 관련 소식\n등락의 직접 원인으로 확인된 내용은 아닙니다.\n\n" + news.answer,
      sources: news.sources, context, failed: !!news.followUp || news.questionType === "UNKNOWN" };
  }
  const points: Point[] = [];
  for (let i = 0; i < positions.length; i += 50) {
    const codes = positions.slice(i, i + 50).map(p => p.stockCd).join(",");
    const res = await api.get<{ data: Point[] }>("/api/v1/stocks/price/history/batch", { params: { codes, years: days > 350 ? 2 : 1 } });
    points.push(...res.data.data);
  }
  const rows = movements(positions, points, today, days);
  if (!rows.length) return { answer: "비교할 기간의 종가가 부족해요. 다른 기간으로 확인해 주세요.", context, failed: true };
  const label = days === 1 ? "최근 두 거래일" : "최근 " + days + "일";
  const lines = [label + " · 보유 종목 " + rows.length + "개 분석"];
  const chosen = purpose === "worst" ? rows[rows.length - 1] : rows[0];
  if (purpose === "overview") {
    const up = rows.filter(r => r.pct > 0).length;
    const down = rows.filter(r => r.pct < 0).length;
    lines.push("상승 " + up + " · 하락 " + down + " · 보합 " + (rows.length - up - down));
    for (const currency of new Set(rows.map(r => r.currency))) {
      const group = rows.filter(r => r.currency === currency);
      const base = group.reduce((s, r) => s + r.start, 0);
      const end = group.reduce((s, r) => s + r.end, 0);
      lines.push(currency + " 보유분 등락률 " + percent((end / base - 1) * 100));
    }
  } else lines.push(purpose === "worst" ? "등락률이 가장 낮은 종목" : "등락률이 가장 높은 종목");
  lines.push("");
  for (const r of purpose === "overview" ? rows : [chosen]) {
    lines.push((r.stockNmKo ? r.stockNmKo + " · " : "") + r.stockCd + "  " + percent(r.pct)
      + "  (" + r.from + " → " + r.to + ")");
  }
  if (positions.length > rows.length) lines.push("종가 부족으로 제외: " + positions.filter(p => !rows.some(r => r.stockCd === p.stockCd)).map(p => p.stockCd).join(", "));
  lines.push("\n현재 보유 수량과 종가 기준입니다. 기간 중 매매·배당·환율 변동은 제외했습니다.");
  const next = { ...context, focus: purpose === "overview" && rows.length > 1 ? undefined : chosen.stockCd };
  if (purpose !== "overview") return { answer: lines.join("\n"), context: next };
  try {
    const news = (await askMarketQuestion("보유 종목 하루 뉴스", null, id)).data.data;
    lines.push("\n최근 24시간 주요 소식 · 등락 원인으로 단정할 수 없습니다.", news.answer);
    return { answer: lines.join("\n"), context: next, sources: news.sources };
  } catch {
    return { answer: lines.join("\n") + "\n\n최근 뉴스를 불러오지 못했어요.", context: next };
  }
}
