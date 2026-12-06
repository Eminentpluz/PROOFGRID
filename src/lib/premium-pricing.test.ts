import { describe, expect, it } from "vitest";
import { buildPremiumQuote } from "./premium-pricing";
import { getPiNetworkForRequest, hasPiApiKeyForNetwork } from "./pi-network";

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
    expect(() => buildPremiumQuote(1000, now, now)).toThrow(/cannot fit/i);
  });

  it("expires quotes after 60 seconds", () => {
    const now = Date.now();
    const quote = buildPremiumQuote(0.05, now, now);
    expect(quote.quoteExpiresAt - now).toBe(60_000);
  });
});


describe("Pi app network routing", () => {
  it("routes the Mainnet hostname to Pi Network", () => {
    const request = new Request("https://proofgrid-mainnet.vercel.app/api/premium/health");
    expect(getPiNetworkForRequest(request)).toBe("Pi Network");
  });

  it("routes the Testnet hostname to Pi Testnet", () => {
    const request = new Request("https://proofgrid-virid.vercel.app/api/premium/health");
    expect(getPiNetworkForRequest(request)).toBe("Pi Testnet");
  });

  it("never reuses the Testnet API key for Mainnet", () => {
    const previousTestnet = process.env.PI_API_KEY;
    const previousMainnet = process.env.PI_MAINNET_API_KEY;
    try {
      process.env.PI_API_KEY = "testnet-only-key";
      delete process.env.PI_MAINNET_API_KEY;
      expect(hasPiApiKeyForNetwork("Pi Testnet")).toBe(true);
      expect(hasPiApiKeyForNetwork("Pi Network")).toBe(false);
    } finally {
      if (previousTestnet === undefined) delete process.env.PI_API_KEY;
      else process.env.PI_API_KEY = previousTestnet;
      if (previousMainnet === undefined) delete process.env.PI_MAINNET_API_KEY;
      else process.env.PI_MAINNET_API_KEY = previousMainnet;
    }
  });
});
