import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";
import { getPiNetworkForRequest, getPremiumBearer, getPiPayment, grantPremiumEntitlement, piPlatformAction, validatePremiumPayment, verifyPremiumIdentity } from "@/lib/premium-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const identity = await verifyPremiumIdentity(getPremiumBearer(request));
  if (!identity) return NextResponse.json({ success: false, error: "Reconnect your Pi account to recover this payment." }, { status: 401 });
  const body = await request.json().catch(() => null) as { paymentId?: string; txid?: string } | null;
  if (!body?.paymentId) return NextResponse.json({ success: false, error: "Payment identifier is missing." }, { status: 400 });
  try {
    const network = getPiNetworkForRequest(request);
    const payment = await getPiPayment(body.paymentId, network);
    const orderId = String(payment.metadata?.orderId ?? "");
    if (!orderId) throw new Error("No PROOFGRID order is linked to this Pi payment.");
    const result = await getDbPool().query(
      "SELECT id, pi_uid, amount_pi, quote_expires_at, payment_network, status, pi_payment_id FROM premium_payment_orders WHERE id = $1",
      [orderId],
    );
    const order = result.rows[0];
    if (!order || order.pi_uid !== identity.uid) throw new Error("This incomplete payment does not belong to your Pi account.");
    if (order.payment_network && order.payment_network !== network) throw new Error("This order belongs to a different Pi network.");
    if (order.status === "COMPLETED") return NextResponse.json({ success: true, premium: true });
    const txid = body.txid || payment.transaction?.txid;
    if (!txid) return NextResponse.json({ success: true, pending: true, message: "Payment is not yet submitted to the Pi blockchain." });
    validatePremiumPayment(payment, order, identity, txid);
    const completion = payment.status?.developer_completed && payment.transaction?.verified
      ? payment
      : await piPlatformAction(body.paymentId, "complete", txid, network);
    const verified = completion.status?.developer_completed && completion.transaction?.verified
      ? completion
      : await getPiPayment(body.paymentId, network);
    await grantPremiumEntitlement(orderId, verified, txid);
    return NextResponse.json({ success: true, premium: true });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Payment recovery failed." }, { status: 409 });
  }
}
