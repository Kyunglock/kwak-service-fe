import { withExchangeRate } from "@/app/contexts/withExchangeRate";
import { useState } from "react";
import { ChevronDown, CalendarDays } from "lucide-react";
import type { PortfolioItemResponse, DividendHistoryRecord } from "@/app/types";
import { useCurrency } from "@/app/contexts/CurrencyContext";
import { forecastDividends } from "./forecastDividends";
import "./dividendForecast.css";

const colors = ["#3266e5", "#0b9b8b", "#9062da", "#e29830", "#cf5985", "#478eb9"];

function DividendForecastView({ rows, history }: {
  rows: PortfolioItemResponse[]; history: Record<string, DividendHistoryRecord[]>;
}) {
  const { currency, convert } = useCurrency();
  const [selected, select] = useState<number | null>(null);
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const { months, total, stocks, missing } = forecastDividends(rows, history, convert, today);
  const fmt = new Intl.NumberFormat(currency === "USD" ? "en-US" : "ko-KR", { style: "currency", currency }).format;
  const peak = Math.max(...months);
  const value = (s: typeof stocks[number]) => selected === null ? s.total : s.months[selected];
  const subtotal = selected === null ? total : months[selected];
  const visible = stocks.filter(s => value(s) > 0).sort((a, b) => value(b) - value(a));
  const color = (index: number) => colors[index] ?? "#8796ad";

  return <div className="div-forecast">
    {total > 0 ? <>
      <section className="df-total">
        <span>{today.slice(0, 4)}년 예상 배당금 · 세전</span>
        <strong>{fmt(total)}</strong>
        <div>월평균 <b>{fmt(total / 12)}</b> · 배당 종목 <b>{stocks.length}개</b></div>
      </section>
      <section>
        <div className="df-heading"><b><CalendarDays size={15} /> 월별 예상액</b>
          <small>최대 {months.indexOf(peak) + 1}월 · {fmt(peak)}</small>
        </div>
        <div className="df-chart" role="group" aria-label="월별 예상 배당금">
          {months.map((amount, i) => <button key={i} type="button" aria-pressed={selected === i}
            aria-label={i + 1 + "월 예상 배당금 " + fmt(amount)} title={i + 1 + "월 · " + fmt(amount)}
            onClick={() => select(selected === i ? null : i)}>
            <span className="df-bar" style={{ height: Math.max(3, 86 * amount / peak) }}>
              {stocks.map((s, j) => s.months[i] > 0 && <span key={s.code}
                style={{ height: (100 * s.months[i] / amount) + "%", background: color(j) }} />)}
            </span>
            {i + 1}
          </button>)}
        </div>
        <small>월을 선택하면 아래에서 종목별 예상액을 볼 수 있어요.</small>
      </section>
      <section aria-live="polite">
        <div className="df-heading">
          <b>{selected === null ? "연간" : selected + 1 + "월"} 종목별 배당금</b>
          {selected !== null && <button type="button" onClick={() => select(null)}>연간 보기</button>}
        </div>
        {selected !== null && <div className="df-subtotal">{visible.length}개 종목 합계 <b>{fmt(subtotal)}</b></div>}
        {visible.length === 0 && <p>이달에 해당하는 배당 기록이 없어요.</p>}
        {visible.map(s => <details key={s.code} className="df-stock">
          <summary>
            <i style={{ background: color(stocks.indexOf(s)) }} />
            <span><b>{s.name}</b><small>{s.name !== s.code && s.code + " · "}{s.qty.toLocaleString("ko-KR")}주</small></span>
            <span><b>{fmt(value(s))}</b><small>{(value(s) * 100 / subtotal).toFixed(1)}%</small></span>
            <ChevronDown size={14} aria-hidden />
          </summary>
          <div className="df-breakdown">
            <p>연간 주당 배당금 {s.perShare.toLocaleString("ko-KR", { maximumFractionDigits: 6 })} {s.currency} × {s.qty}주</p>
            {s.months.map((v, i) => v > 0 && <div key={i}><span>{i + 1}월</span><b>{fmt(v)}</b></div>)}
            {s.fallback && <small>지급일이 없는 기록은 배당락월을 사용했어요.</small>}
          </div>
        </details>)}
      </section>
      <details className="df-quarters"><summary>분기별 예상액</summary>
        {Array.from({ length: 4 }, (_, i) => <div key={i}><span>{i + 1}분기</span>
          <b>{fmt(months.slice(i * 3, i * 3 + 3).reduce((a, b) => a + b, 0))}</b></div>)}
      </details>
    </> : <p>최근 1년간 확인된 배당 기록이 없어 예상액을 계산할 수 없어요.</p>}
    {missing.length > 0 && <details><summary>배당 기록이 없는 종목 {missing.length}개</summary>
      <p>{missing.map(s => s.name).join(", ")}</p></details>}
    <small>{today} 기준 최근 1년의 주당 배당금과 지급월이 올해도 같다고 가정해 현재 보유 수량으로 계산했어요. 지급일이 없으면 배당락일을 사용해요. 실제 수령액과 지급 시기는 달라질 수 있어요.</small>
  </div>;
}

export const DividendForecast = withExchangeRate(DividendForecastView);
