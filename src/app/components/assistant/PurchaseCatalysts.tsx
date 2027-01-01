import { ChevronDown, TrendingDown, TrendingUp } from "lucide-react";
import "./purchaseCatalysts.css";
import { useHoldingCatalysts } from "./useHoldingCatalysts";

export function PurchaseCatalysts({ portfolioId, codes }: { portfolioId: number; codes: string[] }) {
  const data = useHoldingCatalysts(portfolioId, true);
  return <HoldingCatalysts codes={codes} {...data} />;
}

export function HoldingCatalysts({ codes, rows, reload, label }: { codes: string[]; label?: string } & ReturnType<typeof useHoldingCatalysts>) {
  return <div aria-live="polite" className="mb-4 space-y-3 text-sm">
    {rows === undefined ? <p>호재·악재를 불러오는 중이에요.</p> : rows === null ?
      <button type="button" className="text-primary" onClick={reload}>호재·악재 다시 불러오기</button>
      : codes.map(code => {
        const items = rows.filter(row => row.ticker === code);
        const latest = items[0];
        return <section key={code} className="purchase-news" aria-label={(label || latest?.name || code) + " 호재·악재"}>
          <header>
            <h3>{latest?.name || label || code} · 호재·악재</h3>
            {latest?.baseDt && <time>{latest.baseDt} 기준</time>}
          </header>
          {!items.length && <p className="text-muted-foreground">저장된 호재·악재가 없어요.</p>}
          {(["POSITIVE", "NEGATIVE"] as const).map(type => {
            const group = items.filter(item => item.type === type).sort((a, b) => b.impact - a.impact);
            if (!group.length) return null;
            const positive = type === "POSITIVE";
            const Icon = positive ? TrendingUp : TrendingDown;
            return <section key={type} data-kind={type}>
              <h4><Icon size={19} aria-hidden />{positive ? "호재" : "악재"} {group.length}건</h4>
              {group.map((item, index) => {
                const label = <span>
                  <strong>{item.title}</strong>
                  <small>영향 {["", "낮음", "보통", "높음"][item.impact] || "보통"}</small>
                </span>;
                return item.detail ? <details key={index}>
                  <summary>{label}<ChevronDown size={18} aria-hidden /></summary>
                  <p>{item.detail}</p>
                </details> : <div key={index}>{label}</div>;
              })}
            </section>;
          })}
        </section>;
      })}
  </div>;
}
