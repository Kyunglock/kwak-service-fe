import apiClient from "@/app/utils/apiClient";

export interface Quote {
  rate: number;
  observedAt: string;
}

export function validateQuote(data: Quote): Quote {
  if (!Number.isFinite(data?.rate) || data.rate <= 0 || !Number.isFinite(Date.parse(data.observedAt))) {
    throw new Error("Invalid USD/KRW quote");
  }
  return data;
}

export async function latestQuote() {
  const { data } = await apiClient.get<Quote>("/api/v1/exchange-rates/latest", { timeout: 10000 });
  return validateQuote(data);
}

export function convertAmount(amount: number, from: string, to: string, rate: number | null) {
  if (from === to || amount === 0) return amount;
  if (!rate) return NaN;
  return from === "KRW" ? amount / rate : amount * rate;
}
