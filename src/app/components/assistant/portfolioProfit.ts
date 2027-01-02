import type { DividendHistoryRecord } from "@/app/types";
import {
  date,
  signed,
  sum,
  usd,
  won,
  type Trade,
  type Point,
} from "./portfolioReview";

export type Rates = Record<string, { KRW: number }>;
export function exchangeTable(rates: Rates, today: string) {
  const days = Object.keys(rates)
    .filter((d) => d <= today && rates[d].KRW > 0)
    .sort()
    .reverse();
  const rate = (day: string) => {
    const d = days.find((x) => x <= day);
    return d && Date.parse(day) - Date.parse(d) <= 7 * 86400000
      ? rates[d].KRW
      : NaN;
  };
  return { rate, days, spot: rates[days[0]]?.KRW };
}
export const onlyFx = (text:string) => /환(?:차익|차손|손익|차손익)만/.test(text.replace(/\s/g, ""));

export function profitSummary(
  text: string,
  trades: Trade[],
  prices: Point[],
  divs: DividendHistoryRecord[],
  today: string,
  rates: Rates,
  quote?: import("@/app/services/exchangeRate").Quote,
) {
  const domestic = trades[0]?.currency === "KRW";
  const money = domestic ? won : usd;
  const { days, spot: dailySpot, rate } = exchangeTable(rates, today);
  const spot = quote?.rate ?? dailySpot;
  const asOf = quote
    ? new Date(quote.observedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" }) + " KST"
    : days[0];
  const missing: string[] = [];
  let unknown = 0;
  const rows = [...new Set(trades.map((t) => t.stockCd))].flatMap((code) => {
    const tx = trades.filter((t) => t.stockCd === code);
    const qty = sum(tx, signed);
    const close = prices
      .filter((p) => p.stockCd === code && p.close > 0)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    if (
      qty < -1e-8 ||
      (qty > 1e-8 && (!close || tx.some((t) => date(t) > close.date)))
    ) {
      missing.push(code);
      return [];
    }
    const stock =
      qty * (close?.close ?? 0) - sum(tx, (t) => signed(t) * t.price);
    const fees = sum(tx, (t) => Number(t.fee || 0) + Number(t.tax || 0));
    const fx = domestic
      ? 0
      : sum(
          tx,
          (t) =>
            (signed(t) * t.price + Number(t.fee || 0) + Number(t.tax || 0)) *
            (spot - rate(date(t))),
        );
    let dividend = 0,
      divWon = 0;
    for (const d of divs.filter(
      (d) => d.stockCd === code && d.exDate <= today,
    )) {
      const amount =
        sum(
          tx.filter((t) => date(t) < d.exDate),
          signed,
        ) * d.dividend;
      if (amount <= 0) continue;
      if (!d.paymentDt) unknown += amount;
      else if (d.paymentDt <= today) {
        dividend += amount;
        divWon += amount * rate(d.paymentDt);
      }
    }
    return [
      {
        code,
        stock,
        fees,
        fx,
        dividend,
        net: stock - fees + dividend,
        krw: domestic
          ? stock - fees + dividend
          : (stock - fees) * spot + fx + divWon,
      },
    ];
  });
  if (!rows.length)
    return {
      answer:
        "보유 수량이나 종가가 부족해 계산하지 못했어요. " + missing.join(", "),
    };
  const total = sum(rows, (r) => r.krw);
  const valid =
    domestic || (Number.isFinite(total) && Number.isFinite(rate(today)));
  const fxValid =
    !domestic &&
    Number.isFinite(rate(today)) &&
    rows.every((r) => Number.isFinite(r.fx));
  const fx =
    "매매 환차손익 " + (fxValid ? won(sum(rows, (r) => r.fx)) : "계산 불가");
  const omitted = missing.length ? "계산 제외 · " + missing.join(", ") : "";
  if (onlyFx(text)) {
    if (domestic)
      return { answer: "원화 종목은 매매 환차손익 계산에서 제외했어요." };
    return {
      answer: [
        fx,
        ...(fxValid
          ? rows.map((r) => r.code + "  " + won(r.fx))
          : ["거래일 또는 최근 환율이 부족해요."]),
        omitted,
        fxValid
          ? "거래일 환율과 " +
            asOf +
            " 기준 환율(" +
            spot +
            "원)로 추정했어요."
          : "",
      ]
        .filter(Boolean)
        .join("\n"),
    };
  }
  const lines = [
    "누적 손익 추정 " +
      (valid ? won(total) : money(sum(rows, (r) => r.net)) + " (환율 제외)"),
    "매매·평가손익 " +
      money(sum(rows, (r) => r.stock)) +
      "\n세전 배당 " +
      money(sum(rows, (r) => r.dividend)) +
      "\n수수료·세금 " +
      money(sum(rows, (r) => r.fees)),
    domestic ? "" : fx,
    ...(/종목별|자세히/.test(text)
      ? rows.map((r) => r.code + "  " + (valid ? won(r.krw) : money(r.net)))
      : []),
    omitted,
    unknown ? "지급일 미확인 배당 " + money(unknown) + " 제외" : "",
    domestic
      ? ""
      : valid
        ? (quote ? "USD/KRW " : "Frankfurter USD/KRW ") +
          asOf +
          " · " +
          spot.toLocaleString("ko-KR") +
          "원\n매매일과 배당 지급일에 환전한 것으로 보고, 보유분은 최신 종가와 환율로 계산했어요."
        : "일별 환율이 부족해 원화 합계는 제외했어요.",
  ];
  return {
    answer: lines.filter(Boolean).join("\n"),
    total: valid && !missing.length ? total : undefined,
  };
}

export function profitAnswer(...args: Parameters<typeof profitSummary>) {
  return profitSummary(...args).answer;
}
