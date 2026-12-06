import { NextResponse } from "next/server";
import { z } from "zod";
import { getDbPool } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const messageSchema = z.object({ message: z.string().trim().min(2).max(4000) });

async function getIdentity(request: Request) {
  const token = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const response = await fetch("https://api.minepi.com/v2/me", { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
  if (!response.ok) return null;
  const parsed = z.object({ uid: z.string().min(1), username: z.string().min(1) }).safeParse(await response.json());
  return parsed.success ? parsed.data : null;
}
async function ensureTable() {
  await getDbPool().query(\`
    CREATE TABLE IF NOT EXISTS proof_messages (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      proof_request_id uuid NOT NULL REFERENCES proof_requests(id) ON DELETE CASCADE,
      sender_pi_uid text NOT NULL,
      sender_name text NOT NULL,
      sender_role text NOT NULL CHECK (sender_role IN ('ADMIN','SUBMITTER')),
      message text NOT NULL CHECK (char_length(message) BETWEEN 2 AND 4000),
      created_at timestamptz NOT NULL DEFAULT now()
    );
    ALTER TABLE proof_messages ADD COLUMN IF NOT EXISTS read_at timestamptz;
    CREATE INDEX IF NOT EXISTS proof_messages_proof_created_idx ON proof_messages(proof_request_id, created_at ASC);
  \`);
}
async function ownedProof(proofId: string, uid: string) {
  return getDbPool().query(
    "SELECT p.id FROM proof_requests p JOIN users u ON u.id = p.creator_id WHERE p.id = $1 AND u.pi_uid = $2 LIMIT 1",
    [proofId, uid],
  );
}
export async function GET(request: Request, context: { params: Promise<{ proofId: string }> }) {
  const { proofId } = await context.params;
  if (!z.string().uuid().safeParse(proofId).success) return NextResponse.json({ success: false, error: "Invalid application ID." }, { status: 400 });
  let user;
  try { user = await getIdentity(request); } catch { return NextResponse.json({ success: false, error: "Pi identity service is unavailable." }, { status: 502 }); }
  if (!user) return NextResponse.json({ success: false, error: "Sign in with Pi to open this application." }, { status: 401 });
  try {
    if (!(await ownedProof(proofId, user.uid)).rowCount) return NextResponse.json({ success: false, error: "This application does not belong to your Pi account." }, { status: 404 });
    await ensureTable();
    const pool = getDbPool();
    const result = await pool.query("SELECT id, sender_name, sender_role, message, created_at, read_at FROM proof_messages WHERE proof_request_id = $1 ORDER BY created_at ASC", [proofId]);
    await pool.query("UPDATE proof_messages SET read_at = now() WHERE proof_request_id = $1 AND sender_role = 'ADMIN' AND read_at IS NULL", [proofId]);
    return NextResponse.json({ success: true, messages: result.rows }, { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ success: false, error: "Application messages could not be loaded." }, { status: 503 }); }
}
export async function POST(request: Request, context: { params: Promise<{ proofId: string }> }) {
  const { proofId } = await context.params;
  if (!z.string().uuid().safeParse(proofId).success) return NextResponse.json({ success: false, error: "Invalid application ID." }, { status: 400 });
  let user;
  try { user = await getIdentity(request); } catch { return NextResponse.json({ success: false, error: "Pi identity service is unavailable." }, { status: 502 }); }
  if (!user) return NextResponse.json({ success: false, error: "Sign in with Pi to reply." }, { status: 401 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ success: false, error: "Invalid message request." }, { status: 400 }); }
  const parsed = messageSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ success: false, error: "Write a message between 2 and 4,000 characters." }, { status: 400 });
  try {
    if (!(await ownedProof(proofId, user.uid)).rowCount) return NextResponse.json({ success: false, error: "This application does not belong to your Pi account." }, { status: 404 });
    await ensureTable();
    const result = await getDbPool().query(
      \`INSERT INTO proof_messages (proof_request_id, sender_pi_uid, sender_name, sender_role, message)
       VALUES ($1, $2, $3, 'SUBMITTER', $4) RETURNING id, sender_name, sender_role, message, created_at\`,
      [proofId, user.uid, user.username, parsed.data.message],
    );
    await getDbPool().query("UPDATE proof_messages SET message = $2 WHERE id = $1", [result.rows[0].id, parsed.data.message]);
    return NextResponse.json({ success: true, message: { ...result.rows[0], message: parsed.data.message } }, { status: 201 });
  } catch { return NextResponse.json({ success: false, error: "Your reply could not be sent. Please try again." }, { status: 503 }); }
}
