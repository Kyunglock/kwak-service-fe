import { withExchangeRate } from "@/app/contexts/withExchangeRate";
import { domesticCode, stockLabel, tickerLabel, valuationQuote } from "./stockLabel";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { HoldingCatalysts } from "./PurchaseCatalysts";
import { useHoldingCatalysts } from "./useHoldingCatalysts";
import { useCurrency } from "@/app/contexts/CurrencyContext";
import type { PortfolioItemResponse, StockPrice, TradeConfirmItem } from "@/app/types";
import { CurrencyToggleButton } from "../ui/CurrencyToggleButton";
import "./miniPortfolio.css";

const colors = ["#3168e9", "#12a99b", "#9062d7", "#f59f42", "#95a6c1"];
const money = (value: number, currency: string) =>
  value.toLocaleString(currency === "USD" ? "en-US" : "ko-KR", { style: "currency", currency });
const qty = (n: number) => n.toLocaleString("ko-KR", { maximumFractionDigits: 10 }) + "주";
const tone = (n: number) => n === 0 ? undefined : n > 0 ? "var(--up)" : "var(--down)";
const percent = (gain: number, cost: number) =>
  cost > 0 ? (gain > 0 ? "+" : "") + (100 * gain / cost).toFixed(2) + "%" : "—";

type Props = {
  portfolioId: number;
  holdings: PortfolioItemResponse[];
  savedCodes: string[];
  boughtCodes: string[];
  prices?: Record<string, StockPrice>;
};

export function BuyPreview({ holdings, buys, names }: { holdings: PortfolioItemResponse[]; buys: TradeConfirmItem[]; names: Map<string, string> }) {
  const orders = new Map<string, { code: string; unit: string; count: number; amount: number }>();
  for (const item of buys) {
    if (item.transType !== "BUY") continue;
    const code = item.stockCd;
    const unit = item.currency || holdings.find(p => p.stockCd === code)?.currency || "USD";
    const key = unit + code;
    const order = orders.get(key) ?? { code, unit, count: 0, amount: 0 };
    order.count += item.qty;
    order.amount += item.qty * item.price;
    orders.set(key, order);
  }

  const preview = Array.from(orders, ([key, order]) => {
    const p = holdings.find(row => row.currency + row.stockCd === key);
    const count = (p?.holdQty ?? 0) + order.count;
    const avg = ((p?.buyAmount ?? 0) + order.amount) / count;
    return (
      <div className="mini-line" key={key}>
        <strong>{tickerLabel({ stockCd: order.code, stockNmKo: p?.stockNmKo, stockNm: names.get(order.code) || p?.stockNm })} · {qty(count)}</strong>
        <span>{p ? money(p.buyPrice, order.unit) : "신규"} → <b>{money(avg, order.unit)}</b></span>
      </div>
    );
  });
  return preview.length ? (
    <div className="mini-preview" aria-live="polite">
      <p>매수 후 예상 평단가 · 저장 전</p>{preview}
    </div>
  ) : null;
}

function MiniPortfolioView({ portfolioId, holdings, savedCodes, boughtCodes, prices }: Props) {
  const [expanded, setExpanded] = useState(boughtCodes);
  const priority = (code: string) => boughtCodes.includes(code) ? 2 : savedCodes.includes(code) ? 1 : 0;
  const catalysts = useHoldingCatalysts(portfolioId, holdings.length > 0);
  const counts = new Map<string, { POSITIVE: number; NEGATIVE: number }>();
  for (const item of catalysts.rows ?? []) {
    const count = counts.get(item.ticker) ?? { POSITIVE: 0, NEGATIVE: 0 };
    count[item.type]++;
    counts.set(item.ticker, count);
  }
  const { convert, currency } = useCurrency();
  const rows = holdings.map(p => {
    const { price, label } = valuationQuote(p, prices?.[p.stockCd]?.currentPrice);
    const value = price == null ? p.buyAmount : price * p.holdQty;
    const key = p.currency + p.stockCd;
    return { ...p, key, price, label, gain: value - p.buyAmount,
      value: convert(value, p.currency), cost: convert(p.buyAmount, p.currency) };
  }).sort((a, b) => b.value - a.value);
  const total = rows.reduce((sum, p) => sum + p.value, 0);
  const cost = rows.reduce((sum, p) => sum + p.cost, 0);
  const gain = total - cost;
  const slices = rows.slice(0, 4).map(p => ({ label: tickerLabel(p), value: p.value }));
  if (rows.length > 4) slices.push({
    label: rows.length === 5 ? tickerLabel(rows[4]) : "기타 " + (rows.length - 4) + "종목",
    value: rows.slice(4).reduce((sum, p) => sum + p.value, 0),
  });
  let end = 0;
  const stops = slices.map((s, i) => {
    const start = end;
    end += total ? 100 * s.value / total : 0;
    return colors[i] + " " + start + "% " + end + "%";
  });
  return (
    <div className="mini-book">
      {rows.length > 0 && <>
        <div className="mini-line"><span>총 평가금액</span><CurrencyToggleButton /></div>
        <strong className="mini-total">{money(total, currency)}</strong>
        <div className="mini-pnl">평가손익 <b style={{ color: tone(gain) }}>
          {gain > 0 ? "+" : ""}{money(gain, currency)} · {percent(gain, cost)}
        </b></div>
      </>}
      {!rows.length ? <p>아직 보유한 종목이 없어요.</p> : <>
        <div className="mini-line"><strong>보유 종목 {rows.length}</strong><small>거래 통화 기준</small></div>
        <ul aria-label="현재 보유 종목">
          {rows.map((p, i) => ({ ...p, color: colors[Math.min(i, 4)] }))
            .sort((a, b) => priority(b.stockCd) - priority(a.stockCd))
            .map(p => {
            const name = stockLabel(p);
            const recent = savedCodes.includes(p.stockCd);
            const count = counts.get(p.stockCd);
            const open = !!count && expanded.includes(p.stockCd);
            return <li key={p.key}>
              <button type="button" className={recent ? "mini-position mini-buy" : "mini-position"}
                disabled={!count && catalysts.rows !== null}
                aria-expanded={count ? open : undefined} onClick={event => {
                  if (catalysts.rows === null) return catalysts.reload();
                  const button = event.currentTarget;
                  setExpanded(open ? expanded.filter(code => code !== p.stockCd) : [p.stockCd]);
                  if (!open) requestAnimationFrame(() => button.scrollIntoView({ block: "nearest" }));
                }}>
                <span className="mini-line">
                  <strong><i style={{ background: p.color }} />{name}
                    {!domesticCode(p.stockCd) && name !== p.stockCd && <small> {p.stockCd}</small>}
                    {recent && <em>저장 완료</em>}
                  </strong>
                  <span className="mini-quantity"><b>{qty(p.holdQty)}</b>
                    <span className="mini-issues">
                      {count ? <>
                        {count.POSITIVE > 0 && <span data-kind="positive">호재 {count.POSITIVE}건</span>}
                        {count.NEGATIVE > 0 && <span data-kind="negative">악재 {count.NEGATIVE}건</span>}
                        <ChevronDown size={15} aria-hidden />
                      </> : catalysts.rows === undefined ? "호재·악재 조회 중" :
                        catalysts.rows === null ? "조회 실패 · 재시도" : "호재·악재 없음"}
                    </span>
                  </span>
                </span>
                <span className="mini-data">
                  <span><small>평단가 </small>{money(p.buyPrice, p.currency)}</span>
                  <span><small>{p.label} </small>{p.price == null ? "—" : money(p.price, p.currency)}</span>
                  <span style={{ color: tone(p.gain) }}><small>평가손익 </small>{p.price == null ? "—" : money(p.gain, p.currency)}</span>
                  <b style={{ color: tone(p.gain) }}><small>수익률 </small>{p.price == null ? "—" : percent(p.gain, p.buyAmount)}</b>
                </span>
              </button>
              {open && <HoldingCatalysts label={tickerLabel(p)} codes={[p.stockCd]} {...catalysts} />}
            </li>;
          })}
        </ul>
        {rows.some(p => p.price == null) && <small>시세가 없는 종목은 매수금액으로 합산합니다.</small>}
      </>}
      {total > 0 && <div className="mini-mix" aria-label="평가금액 기준 투자 비중">
        <div className="mini-ring" style={{ background: "conic-gradient(" + stops.join(",") + ")" }}>
          <div><b>{rows.length}종목</b><small>투자 비중</small></div>
        </div>
        <div>{slices.map((s, i) => <div className="mini-line" key={i}>
          <span><i style={{ background: colors[i] }} />{s.label}</span>
          <b>{(100 * s.value / total).toFixed(1)}%</b>
        </div>)}</div>
      </div>}
    </div>
  );
}

export const MiniPortfolio = withExchangeRate(MiniPortfolioView);
