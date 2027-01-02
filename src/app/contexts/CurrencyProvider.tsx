import { useEffect, useState } from "react";
import type { ReactNode } from "react";

import { CurrencyContext, type DisplayCurrency } from "./CurrencyContext";

import { convertAmount, latestQuote, type Quote } from "@/app/services/exchangeRate";

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [currency, setCurrency] = useState<DisplayCurrency>("USD");

  const [quote, setQuote] = useState<Quote | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      let delay = 300_000;
      try {
        const next = await latestQuote();
        if (!active) return;
        setQuote(prev => prev && Date.parse(prev.observedAt) > Date.parse(next.observedAt) ? prev : next);
        setFailed(false);
      } catch {
        if (active) setFailed(true);
        delay = 30_000;
      }
      if (active) timer = setTimeout(refresh, delay);
    }
    void refresh();
    return () => { active = false; clearTimeout(timer); };
  }, []);
  const rate = quote?.rate ?? null;
  const rateLabel = quote
    ? `USD/KRW ${quote.rate.toLocaleString("ko-KR", { maximumFractionDigits: 4 })}원 · ${new Date(quote.observedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })} KST 기준${failed || Date.now() - Date.parse(quote.observedAt) > 900_000 ? " (최근 저장값)" : ""}`
    : failed ? "환율을 불러오지 못해 환산을 보류합니다. 자동 재시도 중입니다." : "환율 조회 중…";

  const toggleCurrency = () =>
    setCurrency((prev) => (prev === "USD" ? "KRW" : "USD"));

  function convert(amount: number, fromCurrency: string): number {
    return convertAmount(amount, fromCurrency, currency, rate);
  }

  function format(amount: number, fromCurrency: string): string {
    const converted = convert(amount, fromCurrency);
    if (!Number.isFinite(converted)) return "—";
    if (currency === "KRW") {
      return `₩${Math.round(converted).toLocaleString("ko-KR")}`;
    }
    return `$${converted.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  return (
    <CurrencyContext.Provider value={{ rate, rateLabel, currency, toggleCurrency, setCurrency, convert, format }}>
      {children}
    </CurrencyContext.Provider>
  );
}
