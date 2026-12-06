import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";
import { getPiNetworkForRequest, getPremiumBearer, getPiPayment, grantPremiumEntitlement, piPlatformAction, validatePremiumPayment, verifyPremiumIdentity } from "@/lib/premium-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const identity = await verifyPremiumIdentity(getPremiumBearer(request));
  if (!identity) return NextResponse.json({ success: false, error: "Pi sign-in expired. Reconnect and recover the payment." }, { status: 401 });
  const body = await request.json().catch(() => null) as { paymentId?: string; orderId?: string; txid?: string } | null;
  if (!body?.paymentId || !body?.orderId || !body?.txid) return NextResponse.json({ success: false, error: "Payment completion details are missing." }, { status: 400 });
  try {
    const pool = getDbPool();
    const result = await pool.query(
      "SELECT id, pi_uid, amount_pi, quote_expires_at, payment_network, status, pi_payment_id FROM premium_payment_orders WHERE id = $1",
      [body.orderId],
    );
    const order = result.rows[0];
    if (!order || order.pi_uid !== identity.uid || (order.pi_payment_id && order.pi_payment_id !== body.paymentId)) {
      return NextResponse.json({ success: false, error: "This payment does not belong to the signed-in Pi account." }, { status: 403 });
    }
    const network = getPiNetworkForRequest(request);
    if (order.payment_network && order.payment_network !== network) return NextResponse.json({ success: false, error: "This order belongs to a different Pi network." }, { status: 409 });
    if (order.status === "COMPLETED") return NextResponse.json({ success: true, premium: true });
    const payment = await getPiPayment(body.paymentId, network);
    validatePremiumPayment(payment, order, identity, body.txid);
    const completion = payment.status?.developer_completed && payment.transaction?.verified
      ? payment
      : await piPlatformAction(body.paymentId, "complete", body.txid, network);
    const verified = completion.status?.developer_completed && completion.transaction?.verified
      ? completion
      : await getPiPayment(body.paymentId, network);
    await grantPremiumEntitlement(body.orderId, verified, body.txid);
    return NextResponse.json({ success: true, premium: true });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Pi has not confirmed payment completion." }, { status: 409 });
  }
}
