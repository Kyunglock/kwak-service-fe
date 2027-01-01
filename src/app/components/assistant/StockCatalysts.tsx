import { useEffect, useState } from "react";
import api from "@/app/utils/apiClient";
import type { Catalyst } from "../portfolio/CatalystList";
import { HoldingCatalysts } from "./PurchaseCatalysts";

type Stock = { stockCd: string; stockNm: string };
type Analysis = { stock: Stock & { candidates: Stock[] }; items: Catalyst[] };

export function StockCatalysts({ query, onSelect }: { query: string; onSelect?: (ticker: string) => void }) {
  const [data, setData] = useState<Analysis | null>();
  const [retry, setRetry] = useState(0);
  const reload = () => setRetry(n => n + 1);
  useEffect(() => {
    const controller = new AbortController();
    setData(undefined);
    api.get<{ data: Analysis }>("/api/v1/portfolios/stock-catalysts", {
      params: { query }, signal: controller.signal,
    }).then(res => {
      if (!controller.signal.aborted) setData(res.data.data ?? null);
    }).catch(() => { if (!controller.signal.aborted) setData(null); });
    return () => controller.abort();
  }, [query, retry]);

  if (data === undefined) return <p role="status">호재·악재를 불러오는 중이에요.</p>;
  if (!data) return <button type="button" className="text-primary" onClick={reload}>호재·악재 다시 불러오기</button>;
  const { stock, items } = data;
  if (!stock.stockCd) return stock.candidates.length && onSelect ?
    <div className="flex flex-wrap gap-2">{stock.candidates.map(c =>
      <button key={c.stockCd} type="button" className="rounded-lg border p-2" onClick={() => onSelect(c.stockCd)}>
        {c.stockNm} ({c.stockCd})
      </button>)}</div> : <p>종목을 확인할 수 없어요. 정확한 종목명이나 티커를 입력해 주세요.</p>;
  return <HoldingCatalysts codes={[stock.stockCd]} rows={items} reload={reload} />;
}
