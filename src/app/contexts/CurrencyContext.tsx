import { createContext, useContext } from "react";

export type DisplayCurrency = "KRW" | "USD";

export const EXCHANGE_RATE = 1500; // 1 USD = 1500 KRW

interface CurrencyContextValue {
  currency: DisplayCurrency;
  toggleCurrency: () => void;
  setCurrency: (c: DisplayCurrency) => void;
  /** 금액을 현재 선택된 통화로 변환 */
  convert: (amount: number, fromCurrency: string) => number;
  /** 현재 통화로 포맷된 문자열 반환 */
  format: (amount: number, fromCurrency: string) => string;
}

export const CurrencyContext = createContext<CurrencyContextValue | null>(null);

export function useCurrency() {
  const ctx = useContext(CurrencyContext);
  if (!ctx) throw new Error("useCurrency must be used within CurrencyProvider");
  return ctx;
}
