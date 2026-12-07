export const PREMIUM_USD_CAP = 0.5;
export const PI_NETWORK_FEE = 0.01;
export const QUOTE_TTL_MS = 60_000;
export const MAX_PRICE_AGE_SECONDS = 120;

export type PremiumQuote = {
  piUsdPrice: number;
  amountPi: number;
  networkFeePi: number;
  totalPi: number;
  totalUsd: number;
  priceUpdatedAt: number;
  quoteExpiresAt: number;
};

export function buildPremiumQuote(
  piUsdPrice: number,
  priceUpdatedAt: number,
  now = Date.now(),
  networkFeePi = PI_NETWORK_FEE,
): PremiumQuote {
  if (!Number.isFinite(piUsdPrice) || piUsdPrice <= 0) throw new Error("Pi market price is unavailable.");
  if (!Number.isFinite(priceUpdatedAt) || priceUpdatedAt <= 0) throw new Error("Pi market price timestamp is invalid.");
  const ageSeconds = (now - priceUpdatedAt) / 1000;
  if (ageSeconds < -30 || ageSeconds > MAX_PRICE_AGE_SECONDS) throw new Error("Pi market price is stale. Please try again.");
  if (!Number.isFinite(networkFeePi) || networkFeePi < 0) throw new Error("Pi network fee is invalid.");

  const maxTotalPi = PREMIUM_USD_CAP / piUsdPrice;
  const amountPi = Math.floor((maxTotalPi - networkFeePi) * 10_000_000) / 10_000_000;
  if (!Number.isFinite(amountPi) || amountPi <= 0) throw new Error("The current Pi price and network fee cannot fit within the $0.50 limit.");
  const totalPi = Number((amountPi + networkFeePi).toFixed(7));
  const totalUsd = Number((totalPi * piUsdPrice).toFixed(8));
  if (totalUsd > PREMIUM_USD_CAP) throw new Error("The calculated checkout exceeds the $0.50 limit.");
  return {
    piUsdPrice,
    amountPi,
    networkFeePi,
    totalPi,
    totalUsd,
    priceUpdatedAt,
    quoteExpiresAt: now + QUOTE_TTL_MS,
  };
}
