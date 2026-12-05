import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";
import { ensurePremiumSchema, getPremiumBearer, upsertPremiumUser, verifyPremiumIdentity } from "@/lib/premium-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await verifyPremiumIdentity(getPremiumBearer(request));
  if (!identity) return NextResponse.json({ success: false, error: "Sign in with Pi to continue." }, { status: 401 });

  let stage = "ensure_premium_schema";
  try {
    await ensurePremiumSchema();
    stage = "upsert_pi_user";
    const userId = await upsertPremiumUser(identity);
    stage = "create_database_pool";
    const pool = getDbPool();
    stage = "read_premium_entitlement";
    const result = await pool.query(
      "SELECT granted_at FROM public.premium_entitlements WHERE user_id = $1 AND pi_uid = $2",
      [userId, identity.uid],
    );
    return NextResponse.json(
      { success: true, premium: Boolean(result.rowCount), grantedAt: result.rows[0]?.granted_at ?? null },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const errorCode =
      typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
        ? error.code
        : error instanceof Error
          ? error.name
          : "UNKNOWN";
    console.error("[premium-status] Database status check failed:", { stage, errorCode, error });
    return NextResponse.json(
      {
        success: false,
        error: `Premium status is temporarily unavailable. Diagnostic: ${stage}/${errorCode}`,
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
