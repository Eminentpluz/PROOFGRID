import { NextResponse } from "next/server";
import { z } from "zod";
import { getDbPool } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
    CREATE INDEX IF NOT EXISTS proof_messages_proof_created_idx
      ON proof_messages(proof_request_id, created_at ASC);
  `);
}

export async function GET(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\\s+/i, "").trim();
  if (!token) return NextResponse.json({ success:false, error:"Sign in with Pi to view your messages." }, { status:401 });
  try {
    const piResponse = await fetch("https://api.minepi.com/v2/me", { headers:{ Authorization:"Bearer " + token }, cache:"no-store" });
    if (!piResponse.ok) return NextResponse.json({ success:false, error:"Pi session expired. Sign in again." }, { status:401 });
    const parsed = z.object({ uid:z.string().min(1), username:z.string().min(1) }).safeParse(await piResponse.json());
    if (!parsed.success) return NextResponse.json({ success:false, error:"Pi identity could not be verified." }, { status:401 });
    await ensureTable();
    const result = await getDbPool().query(
      `SELECT pm.id, pm.sender_name, pm.sender_role, pm.message, pm.created_at,
              pr.id AS proof_id, pr.title AS proof_title, pr.status AS proof_status
       FROM proof_messages pm
       JOIN proof_requests pr ON pr.id = pm.proof_request_id
       JOIN users u ON u.id = pr.creator_id
       WHERE u.pi_uid = $1
       ORDER BY pm.created_at DESC`,
      [parsed.data.uid],
    );
    return NextResponse.json({ success:true, messages:result.rows }, { headers:{"Cache-Control":"no-store"} });
  } catch {
    return NextResponse.json({ success:false, error:"Your messages could not be loaded." }, { status:503 });
  }
}
