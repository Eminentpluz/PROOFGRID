import { z } from "zod";
import { getDbPool } from "@/lib/db";

export type PiIdentity = { uid: string; username: string };
export type PiPayment = {
  identifier?: string;
  id?: string;
  user_uid?: string;
  amount?: number;
  memo?: string;
  metadata?: Record<string, unknown>;
  network?: string;
  direction?: string;
  created_at?: string;
  status?: { developer_approved?: boolean; developer_completed?: boolean; transaction_verified?: boolean; cancelled?: boolean; user_cancelled?: boolean };
  transaction?: { txid?: string; verified?: boolean } | null;
};

export function getPremiumBearer(request: Request) {
  const value = request.headers.get("authorization") ?? "";
  return value.startsWith("Bearer ") ? value.slice(7) : "";
}

export async function verifyPremiumIdentity(accessToken: string): Promise<PiIdentity | null> {
  if (!accessToken || accessToken.length > 4096) return null;
  try {
    const response = await fetch("https://api.minepi.com/v2/me", {
      headers: { Authorization: \`Bearer \${accessToken}\` }, cache: "no-store",
    });
    if (!response.ok) return null;
    const parsed = z.object({ uid: z.string().min(1), username: z.string().min(1) }).safeParse(await response.json());
    return parsed.success ? parsed.data : null;
  } catch { return null; }
}

export async function getPiPayment(paymentId: string): Promise<PiPayment> {
  const apiKey = process.env.PI_API_KEY?.trim();
  if (!apiKey) throw new Error("Pi payments are not configured on this environment.");
  const response = await fetch(\`https://api.minepi.com/v2/payments/\${encodeURIComponent(paymentId)}\`, {
    headers: { Authorization: \`Key \${apiKey}\` }, cache: "no-store",
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body || typeof body !== "object") throw new Error("Pi could not confirm this payment.");
  return body as PiPayment;
}

export async function piPlatformAction(paymentId: string, action: "approve" | "complete", txid?: string) {
  const apiKey = process.env.PI_API_KEY?.trim();
  if (!apiKey) throw new Error("Pi payments are not configured on this environment.");
  const response = await fetch(\`https://api.minepi.com/v2/payments/\${encodeURIComponent(paymentId)}/\${action}\`, {
    method: "POST",
    headers: { Authorization: \`Key \${apiKey}\`, "Content-Type": "application/json" },
    body: action === "complete" ? JSON.stringify({ txid }) : undefined,
    cache: "no-store",
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body || typeof body !== "object") throw new Error("Pi payment confirmation failed. The payment has not been unlocked.");
  return body as PiPayment;
}

export async function upsertPremiumUser(identity: PiIdentity) {
  const pool = getDbPool();
  const result = await pool.query<{ id: string }>(
    \`INSERT INTO users (pi_uid, display_name) VALUES ($1,$2)
     ON CONFLICT (pi_uid) DO UPDATE SET display_name = EXCLUDED.display_name, updated_at = now()
     RETURNING id\`,
    [identity.uid, identity.username],
  );
  return result.rows[0].id;
}

export function validatePremiumPayment(
  payment: PiPayment,
  order: { id: string; pi_uid: string; amount_pi: string | number; quote_expires_at: string; payment_network: string | null },
  identity: PiIdentity,
  txid?: string,
) {
  const identifier = payment.identifier ?? payment.id;
  if (!identifier) throw new Error("Pi payment identifier is missing.");
  if (payment.user_uid !== identity.uid || order.pi_uid !== identity.uid) throw new Error("This Pi payment belongs to a different account.");
  if (Math.abs(Number(payment.amount) - Number(order.amount_pi)) > 0.0000001) throw new Error("The Pi payment amount does not match the quoted order.");
  if (payment.memo !== "PROOFGRID Premium lifetime") throw new Error("The Pi payment memo does not match this order.");
  if (payment.metadata?.orderId !== order.id || payment.metadata?.product !== "premium_lifetime") throw new Error("The Pi payment metadata does not match this order.");
  const expectedNetwork = process.env.NEXT_PUBLIC_PI_NETWORK === "testnet" ? "Pi Testnet" : "Pi Network";
  if (payment.network !== expectedNetwork) throw new Error("The Pi payment was made on the wrong network.");
  if (payment.direction && payment.direction !== "user_to_app") throw new Error("This is not a user-to-app payment.");
  if (!payment.created_at || new Date(payment.created_at).getTime() > new Date(order.quote_expires_at).getTime()) {
    throw new Error("The payment was not created within the quote validity window. Request a new quote.");
  }
  if (txid && payment.transaction?.txid && payment.transaction.txid !== txid) throw new Error("The transaction ID does not match Pi's payment record.");
  if (payment.status?.cancelled || payment.status?.user_cancelled) throw new Error("This Pi payment was cancelled.");
  return identifier;
}

export async function grantPremiumEntitlement(orderId: string, payment: PiPayment, txid: string) {
  const pool = getDbPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const locked = await client.query<{ id: string; user_id: string; pi_uid: string; status: string }>(
      "SELECT id, user_id, pi_uid, status FROM premium_payment_orders WHERE id = $1 FOR UPDATE", [orderId],
    );
    if (!locked.rowCount) throw new Error("Premium order was not found.");
    const order = locked.rows[0];
    if (order.status === "COMPLETED") {
      await client.query("COMMIT");
      return;
    }
    if (!payment.status?.developer_completed || !payment.transaction?.verified || payment.transaction.txid !== txid) {
      throw new Error("Pi has not verified and completed this transaction yet.");
    }
    await client.query(
      "UPDATE premium_payment_orders SET status = 'COMPLETED', txid = $2, payment_metadata = $3::jsonb, completed_at = now(), updated_at = now() WHERE id = $1",
      [orderId, txid, JSON.stringify(payment)],
    );
    await client.query(
      "INSERT INTO premium_entitlements (user_id, pi_uid, payment_order_id) VALUES ($1,$2,$3) ON CONFLICT (user_id) DO NOTHING",
      [order.user_id, order.pi_uid, order.id],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally { client.release(); }
}
