import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";
import { getPiNetworkForRequest, getPremiumBearer, getPiPayment, piPlatformAction, validatePremiumPayment, verifyPremiumIdentity } from "@/lib/premium-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const identity = await verifyPremiumIdentity(getPremiumBearer(request));
  if (!identity) return NextResponse.json({ success: false, error: "Pi sign-in expired. Reconnect and try again." }, { status: 401 });
  const body = await request.json().catch(() => null) as { paymentId?: string; orderId?: string } | null;
  if (!body?.paymentId || !body?.orderId) return NextResponse.json({ success: false, error: "Payment details are missing." }, { status: 400 });
  try {
    const pool = getDbPool();
    const result = await pool.query(
      "SELECT id, pi_uid, amount_pi, quote_expires_at, payment_network, status, expires_at FROM premium_payment_orders WHERE id = $1",
      [body.orderId],
    );
    const order = result.rows[0];
    if (!order || order.pi_uid !== identity.uid) return NextResponse.json({ success: false, error: "Premium order not found for this Pi account." }, { status: 404 });
    const network = getPiNetworkForRequest(request);
    if (order.payment_network && order.payment_network !== network) return NextResponse.json({ success: false, error: "This order belongs to a different Pi network." }, { status: 409 });
    if (order.status === "COMPLETED") return NextResponse.json({ success: true, completed: true });
    if (new Date(order.expires_at).getTime() < Date.now()) return NextResponse.json({ success: false, error: "This checkout expired. Request a fresh quote." }, { status: 410 });
    const payment = await getPiPayment(body.paymentId, network);
    validatePremiumPayment(payment, order, identity);
    const existing = await pool.query("SELECT id FROM premium_payment_orders WHERE pi_payment_id = ...[truncated]