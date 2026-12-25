import { useState } from "react";
import type { ReactNode } from "react";

import { CurrencyContext, type DisplayCurrency, EXCHANGE_RATE } from "./CurrencyContext";

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [currency, setCurrency] = useState<DisplayCurrency>("USD");

  const toggleCurrency = () =>
    setCurrency((prev) => (prev === "USD" ? "KRW" : "USD"));

  function convert(amount: number, fromCurrency: string): number {
    if (fromCurrency === currency) return amount;
    if (fromCurrency === "KRW" && currency === "USD") return amount / EXCHANGE_RATE;
    if (fromCurrency === "USD" && currency === "KRW") return amount * EXCHANGE_RATE;
    return amount;
  }

  function format(amount: number, fromCurrency: string): string {
    const converted = convert(amount, fromCurrency);
    if (currency === "KRW") {
      return `₩${Math.round(converted).toLocaleString("ko-KR")}`;
    }
    return `$${converted.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  return (
    <CurrencyContext.Provider value={{ currency, toggleCurrency, setCurrency, convert, format }}>
      {children}
    </CurrencyContext.Provider>
  );
}
