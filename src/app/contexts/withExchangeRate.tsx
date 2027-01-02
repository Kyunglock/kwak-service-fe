import type { ComponentType } from "react";
import { useCurrency } from "./CurrencyContext";

// Keep unrelated pages usable while the first quote is unavailable.
export function withExchangeRate<P extends object>(View: ComponentType<P>) {
  return function RatedView(props: P) {
    const { rate, rateLabel } = useCurrency();
    if (rate === null) return <p role="status" className="p-3 text-sm text-muted-foreground">{rateLabel}</p>;
    return <View {...props} />;
  };
}
