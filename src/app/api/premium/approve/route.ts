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
    const existing = await pool.query("SELECT id FROM premium_payment_orders WHERE pi_payment_id = $1 AND id <> $2", [body.paymentId, body.orderId]);
    if (existing.rowCount) return NextResponse.json({ success: false, error: "This Pi payment is already linked to another order." }, { status: 409 });
    if (!payment.status?.developer_approved) {
      await piPlatformAction(body.paymentId, "approve", undefined, network);
      const approved = await getPiPayment(body.paymentId, network);
      if (!approved.status?.developer_approved) throw new Error("Pi has not confirmed server-side approval yet.");
    }
    await pool.query(
      "UPDATE premium_payment_orders SET pi_payment_id = $2, status = 'APPROVED', payment_network = $3, updated_at = now() WHERE id = $1 AND status IN ('PENDING','APPROVED')",
      [body.orderId, body.paymentId, payment.network ?? null],
    );
    return NextResponse.json({ success: true, approved: true });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Payment approval failed." }, { status: 400 });
  }
}
