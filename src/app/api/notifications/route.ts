import { NextResponse } from "next/server";
import { z } from "zod";
import { getDbPool } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
async function getUid(request: Request) {
  const token = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const response = await fetch("https://api.minepi.com/v2/me", { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
  if (!response.ok) return null;
  const parsed = z.object({ uid: z.string().min(1) }).safeParse(await response.json());
  return parsed.success ? parsed.data.uid : null;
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
  \`);
}
export async function GET(request: Request) {
  let uid: string | null;
  try { uid = await getUid(request); } catch { return NextResponse.json({ success: false, error: "Pi identity service is unavailable." }, { status: 502 }); }
  if (!uid) return NextResponse.json({ success: false, error: "Sign in with Pi to view notifications." }, { status: 401 });
  try {
    await ensureTable();
    const result = await getDbPool().query(
      \`SELECT pm.id, pm.proof_request_id AS "proofId", p.title AS "proofTitle",
        pm.sender_name AS "senderName", pm.message, pm.created_at AS "createdAt", pm.read_at AS "readAt"
       FROM proof_messages pm JOIN proof_requests p ON p.id = pm.proof_request_id
       JOIN users u ON u.id = p.creator_id
       WHERE u.pi_uid = $1 AND pm.sender_role = 'ADMIN'
       ORDER BY pm.created_at DESC LIMIT 20\`,
      [uid],
    );
    return NextResponse.json({ success: true, notifications: result.rows, unreadCount: result.rows.filter((item) => !item.readAt).length }, { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ success: false, error: "Notifications could not be loaded." }, { status: 503 }); }
}
export async function PATCH(request: Request) {
  let uid: string | null;
  try { uid = await getUid(request); } catch { return NextResponse.json({ success: false, error: "Pi identity service is unavailable." }, { status: 502 }); }
  if (!uid) return NextResponse.json({ success: false, error: "Sign in with Pi to update notifications." }, { status: 401 });
  const parsed = z.object({ messageIds: z.array(z.string().uuid()).min(1).max(50) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, error: "Select valid notifications." }, { status: 400 });
  try {
    await ensureTable();
    await getDbPool().query(
      \`UPDATE proof_messages pm SET read_at = now()
       FROM proof_requests p JOIN users u ON u.id = p.creator_id
       WHERE pm.proof_request_id = p.id AND u.pi_uid = $1
         AND pm.sender_role = 'ADMIN' AND pm.id = ANY($2::uuid[])\`,
      [uid, parsed.data.messageIds],
    );
    return NextResponse.json({ success: true });
  } catch { return NextResponse.json({ success: false, error: "Notifications could not be marked as read." }, { status: 503 }); }
}
