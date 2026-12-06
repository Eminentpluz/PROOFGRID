import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";
import { buildPremiumQuote } from "@/lib/premium-pricing";
import { getPiNetworkForRequest, hasPiApiKeyForNetwork, getPremiumBearer, upsertPremiumUser, verifyPremiumIdentity } from "@/lib/premium-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const identity = await verifyPremiumIdentity(getPremiumBearer(request));
  if (!identity) return NextResponse.json({ success: false, error: "Sign in with Pi to continue." }, { status: 401 });
  const piNetwork = getPiNetworkForRequest(request);
  if (!hasPiApiKeyForNetwork(piNetwork)) return NextResponse.json({ success: false, error: "Pi payments are not configured for " + piNetwork + "." }, { status: 503 });
  try {
    const userId = await upsertPremiumUser(identity);
    const pool = getDbPool();
    const existing = await pool.query("SELECT granted_at FROM premium_entitlements WHERE user_id = $1", [userId]);
    if (existing.rowCount) return NextResponse.json({ success: true, alreadyPremium: true, grantedAt: existing.rows[0].granted_at });

    const response = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=pi-network&vs_currencies=usd&include_last_updated_at=true", {
      headers: { Accept: "application/json" }, cache: "no-store",
    });
    if (!response.ok) throw new Error("Live Pi pricing is temporarily unavailable.");
    const data = await response.json() as { "pi-network"?: { usd?: number; last_updated_at?: number } };
    const price = Number(data["pi-network"]?.usd);
    const updatedAt = Number(data["pi-network"]?.last_updated_at) * 1000;
    const quote = buildPremiumQuote(price, updatedAt);
    const quoteExpiry = new Date(quote.quoteExpiresAt);
    const orderExpiry = new Date(Date.now() + 10 * 60_000);
    const order = await pool.query<{ id: string }>(
      `INSERT INTO premium_payment_orders
       (user_id, pi_uid, amount_p...[truncated]