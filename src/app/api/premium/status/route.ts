import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";
import { getPremiumBearer, upsertPremiumUser, verifyPremiumIdentity } from "@/lib/premium-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await verifyPremiumIdentity(getPremiumBearer(request));
  if (!identity) return NextResponse.json({ success: false, error: "Sign in with Pi to continue." }, { status: 401 });
  try {
    const userId = await upsertPremiumUser(identity);
    const result = await getDbPool().query(
      "SELECT granted_at FROM premium_entitlements WHERE user_id = $1 AND pi_uid = $2",
      [userId, identity.uid],
    );
    return NextResponse.json({ success: true, premium: Boolean(result.rowCount), grantedAt: result.rows[0]?.granted_at ?? null }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[premium-status] Database status check failed:", error);
    return NextResponse.json({ success: false, error: "Premium status is temporarily unavailable." }, { status: 503 });
  }
}
