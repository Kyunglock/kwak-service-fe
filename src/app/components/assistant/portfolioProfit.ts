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
export function profitAnswer(
  text: string,
  trades: Trade[],
  prices: Point[],
  divs: DividendHistoryRecord[],
  today: string,
  rates: Rates,
) {
  const days = Object.keys(rates)
    .filter((d) => d <= today && rates[d].KRW > 0)
    .sort()
    .reverse();
  const spot = rates[days[0]]?.KRW;
  const rate = (day: string) => {
    const d = days.find((x) => x <= day);
    return d && Date.parse(day) - Date.parse(d) <= 7 * 86400000
      ? rates[d].KRW
      : NaN;
  };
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
    const fx = sum(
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
        krw: (stock - fees) * spot + fx + divWon,
      },
    ];
  });
  if (!rows.length)
    return (
      "보유 수량이나 종가가 부족해 계산하지 못했어요. " + missing.join(", ")
    );
  const total = sum(rows, (r) => r.krw);
  const valid = Number.isFinite(total) && Number.isFinite(rate(today));
  const fx =
    "매매 환차손익 " + (valid ? won(sum(rows, (r) => r.fx)) : "계산 불가");
  const lines = [
    /환차익만/.test(text)
      ? fx
      : "누적 손익 추정 " +
        (valid ? won(total) : usd(sum(rows, (r) => r.net)) + " (환율 제외)"),
    "매매·평가손익 " +
      usd(sum(rows, (r) => r.stock)) +
      " + 세전 배당 " +
      usd(sum(rows, (r) => r.dividend)) +
      " − 기록된 비용·세금 " +
      usd(sum(rows, (r) => r.fees)),
    /환차익만/.test(text) ? "" : fx,
    ...(/종목별|자세히/.test(text)
      ? rows.map((r) => r.code + "  " + (valid ? won(r.krw) : usd(r.net)))
      : []),
    missing.length ? "계산 제외 · " + missing.join(", ") : "",
    unknown ? "지급일 미확인 배당 " + usd(unknown) + " 제외" : "",
    valid
      ? "Frankfurter USD/KRW " +
        days[0] +
        " · " +
        spot +
        "원. 거래·배당 지급 시 원화로 환전하고 보유분은 최신 종가와 환율로 평가한 가정입니다."
      : "일별 환율이 부족해 환차손익과 원화 합계는 제외했어요.",
  ];
  return lines.filter(Boolean).join("\n");
}
