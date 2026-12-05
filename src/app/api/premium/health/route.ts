import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Temporary, non-sensitive deployment diagnostic for Premium checkout.
export async function GET() {
  const isPreview = process.env.VERCEL_ENV === "preview";
  const databaseConfigured = Boolean(
    (isPreview ? process.env.PREVIEW_DATABASE_URL : process.env.DATABASE_URL)?.trim(),
  );
  const piApiConfigured = Boolean(process.env.PI_API_KEY?.trim());
  const piNetwork = process.env.NEXT_PUBLIC_PI_NETWORK === "testnet" ? "testnet" : "mainnet";
  if (!databaseConfigured) {
    return NextResponse.json(
      { success: false, environment: process.env.VERCEL_ENV ?? "unknown", databaseConfigured, databaseConnected: false, premiumSchemaReady: false, piApiConfigured, piNetwork, failedAt: "database_configuration" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  try {
    const pool = getDbPool();
    await pool.query("SELECT 1");
    const schema = await pool.query<{ users: string | null; orders: string | null; entitlements: string | null }>(
      "SELECT to_regclass('public.users')::text AS users, to_regclass('public.premium_payment_orders')::text AS orders, to_regclass('public.premium_entitlements')::text AS entitlements",
    );
    const ready = Boolean(schema.rows[0]?.users && schema.rows[0]?.orders && schema.rows[0]?.entitlements);
    return NextResponse.json(
      { success: ready, environment: process.env.VERCEL_ENV ?? "unknown", databaseConfigured, databaseConnected: true, premiumSchemaReady: ready, piApiConfigured, piNetwork, missingTables: [!schema.rows[0]?.users ? "users" : null, !schema.rows[0]?.orders ? "premium_payment_orders" : null, !schema.rows[0]?.entitlements ? "premium_entitlements" : null].filter(Boolean) },
      { status: ready ? 200 : 503, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
      ? error.code
      : error instanceof Error ? error.name : "UNKNOWN";
    console.error("[premium-health] Database diagnostic failed:", { code, error });
    return NextResponse.json(
      { success: false, environment: process.env.VERCEL_ENV ?? "unknown", databaseConfigured, databaseConnected: false, premiumSchemaReady: false, piApiConfigured, piNetwork, failedAt: "database_connection", errorCode: code },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
