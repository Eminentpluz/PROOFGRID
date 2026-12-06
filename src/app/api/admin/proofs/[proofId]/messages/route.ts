import { NextResponse } from "next/server";
import { z } from "zod";
import { getDbPool } from "@/lib/db";
import { getAdminRole, getBearerToken, verifyPiAccessToken } from "@/lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({ message: z.string().trim().min(2).max(4000) });

async function ensureTable() {
  await getDbPool().query(`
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
    CREATE INDEX IF NOT EXISTS proof_messages_proof_created_idx
      ON proof_messages(proof_request_id, created_at ASC);
  `);
}

export async function GET(request: Request, context: { params: Promise<{ proofId: string }> }) {
  const { proofId } = await context.params;
  if (!z.string().uuid().safeParse(proofId).success) return NextResponse.json({ success:false, error:"Invalid proof ID." }, { status:400 });
  const identity = await verifyPiAccessToken(getBearerToken(request));
  if (!identity) return NextResponse.json({ success:false, error:"A valid Pi sign-in is required." }, { status:401 });
  const role = await getAdminRole(identity);
  if (!role) return NextResponse.json({ success:false, error:"Admin access required." }, { status:403 });
  try {
    await ensureTable();
    const result = await getDbPool().query(
      "SELECT id, sender_name, sender_role, message, created_at FROM proof_messages WHERE proof_request_id = $1 ORDER BY created_at ASC",
      [proofId],
    );
    await getDbPool().query("UPDATE proof_messages SET read_at = now() WHERE proof_request_id = $1 AND sender_role = 'SUBMITTER' AND read_at IS NULL", [proofId]);
    return NextResponse.json({ success:true, messages:result.rows }, { headers:{"Cache-Control":"no-store"} });
  } catch {
    return NextResponse.json({ success:false, error:"Messages could not be loaded." }, { status:503 });
  }
}

export async function POST(request: Request, context: { params: Promise<{ proofId: string }> }) {
  const { proofId } = await context.params;
  if (!z.string().uuid().safeParse(proofId).success) return NextResponse.json({ success:false, error:"Invalid proof ID." }, { status:400 });
  const identity = await verifyPiAccessToken(getBearerToken(request));
  if (!identity) return NextResponse.json({ success:false, error:"A valid Pi sign-in is required." }, { status:401 });
  const role = await getAdminRole(identity);
  if (!role) return NextResponse.json({ success:false, error:"Admin access required." }, { status:403 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ success:false, error:"Invalid JSON." }, { status:400 }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ success:false, error:"Write a message between 2 and 4,000 characters." }, { status:400 });
  try {
    await ensureTable();
    const result = await getDbPool().query(
      `INSERT INTO proof_messages (proof_request_id, sender_pi_uid, sender_name, sender_role, message)
       SELECT id, $2, $3, 'ADMIN', $4 FROM proof_requests WHERE id = $1
       RETURNING id, sender_name, sender_role, message, created_at`,
      [proofId, identity.uid, identity.username, parsed.data.message],
    );
    if (!result.rowCount) return NextResponse.json({ success:false, error:"Submission not found." }, { status:404 });
    await getDbPool().query(
      "INSERT INTO admin_audit_logs (actor_pi_uid, actor_name, action, target_type, target_id, details) VALUES ($1,$2,'message_submitter','proof',$3,$4::jsonb)",
      [identity.uid, identity.username, proofId, JSON.stringify({ messageId:result.rows[0].id })],
    );
    return NextResponse.json({ success:true, message:result.rows[0] }, { status:201 });
  } catch {
    return NextResponse.json({ success:false, error:"Message could not be sent. Please try again." }, { status:503 });
  }
}
