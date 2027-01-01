import { useEffect, useState } from "react";
import api from "@/app/utils/apiClient";
import { CatalystList, type Catalyst } from "../portfolio/CatalystList";

export function PurchaseCatalysts({ portfolioId, codes }: { portfolioId: number; codes: string[] }) {
  const [rows, setRows] = useState<Catalyst[] | null>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setRows(undefined);
    api.get<{ data: Catalyst[] | null }>("/api/v1/portfolios/" + portfolioId + "/briefing-catalysts",
      { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setRows(data.data ?? []); })
      .catch(() => { if (!controller.signal.aborted) setRows(null); });
    return () => controller.abort();
  }, [portfolioId, codes, retry]);

  return <div aria-live="polite" className="mb-4 space-y-3 text-sm">
    {rows === undefined ? <p>호재·악재를 불러오는 중이에요.</p> : rows === null ?
      <button type="button" className="text-primary" onClick={() => setRetry(n => n + 1)}>호재·악재 다시 불러오기</button>
      : codes.map(code => {
        const items = rows.filter(row => row.ticker === code);
        const latest = items[0];
        return <section key={code} className="rounded-xl border border-border p-3 break-words">
          <h3 className="font-semibold">{latest?.name || code} · 호재·악재</h3>
          {latest?.baseDt && <small className="text-muted-foreground">{latest.baseDt} 기준</small>}
          <CatalystList items={items} state="저장된 호재·악재가 없어요." />
        </section>;
      })}
  </div>;
}
