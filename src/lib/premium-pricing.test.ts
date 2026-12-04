import { describe, expect, it } from "vitest";
import { buildPremiumQuote } from "./premium-pricing";

describe("Premium Pi pricing", () => {
  it("keeps payment plus the 0.01 Pi network fee under the $5 cap", () => {
    const now = Date.now();
    const quote = buildPremiumQuote(0.05, now, now);
    expect(quote.amountPi).toBeGreaterThan(0);
    expect(quote.totalPi).toBeLessThanOrEqual(100);
    expect(quote.totalUsd).toBeLessThanOrEqual(5);
  });

  it("rejects stale market prices", () => {
    const now = Date.now();
    expect(() => buildPremiumQuote(0.05, now - 121_000, now)).toThrow(/stale/i);
  });

  it("rejects invalid prices and fee amounts", () => {
    const now = Date.now();
    expect(() => buildPremiumQuote(0, now, now)).toThrow();
    expect(() => buildPremiumQuote(0.00001, now, now)).toThrow(/cannot fit/i);
  });

  it("expires quotes after 60 seconds", () => {
    const now = Date.now();
    const quote = buildPremiumQuote(0.05, now, now);
    expect(quote.quoteExpiresAt - now).toBe(60_000);
  });
});
