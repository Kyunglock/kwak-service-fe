import { describe, expect, it, vi } from "vitest";
import { convertAmount, validateQuote } from "./exchangeRate";

vi.mock("@/app/utils/apiClient", () => ({ default: {} }));

describe("USD/KRW", () => {
  it("uses the supplied quote in both directions", () => {
    expect(convertAmount(2, "USD", "KRW", 1372.5)).toBe(2745);
    expect(convertAmount(2745, "KRW", "USD", 1372.5)).toBe(2);
    expect(convertAmount(2, "USD", "KRW", 1401)).toBe(2802);
  });
  it("keeps native values and withholds missing conversions", () => {
    expect(convertAmount(2, "USD", "USD", null)).toBe(2);
    expect(convertAmount(2, "USD", "KRW", null)).toBeNaN();
  });
  it("rejects bad quotes", () => {
    for (const rate of [0, -1, Infinity, NaN]) {
      expect(() => validateQuote({ rate, observedAt: "2026-01-01T12:00:00Z" })).toThrow();
    }
    expect(() => validateQuote({ rate: 1372, observedAt: "" })).toThrow();
  });
});
