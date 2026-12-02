import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { getDbPool } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({ proofId: z.string().uuid() });

function validInternalKey(provided: string | null, expected: string | undefined) {
  if (!provided || !expected) return false;
  const left = Buffer.from(provided);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function POST(request: Request) {
  if (!validInternalKey(request.headers.get("x-proofgrid-internal-key"), process.env.PROOFGRID_INTERNAL_API_KEY)) {
    return NextResponse.json({ success: false, error: "Unauthorized." }, { status: 401 });
  }

  let input: unknown;
  try { input = await request.json(); }
  catch { return NextResponse.json({ success: false, error: "Invalid JSON body." }, { status: 400 }); }

  const parsed = bodySchema.safeParse(input);
  if (!parsed.success) return NextResponse.json({ success: false, error: "A valid proofId is required." }, { status: 400 });

  const pool = getDbPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const proofResult = await client.query<{ id: string; creator_id: string; reviewer_quorum: number; status: string }>(
      "SELECT id, creator_id, reviewer_quorum, status FROM proof_requests WHERE id = $1 FOR UPDATE",
      [parsed.data.proofId],
    );
    const proof = proofResult.rows[0];
    if (!proof) {
      await client.query("ROLLBACK");
      return NextResponse.json({ success: false, error: "Proof not found." }, { status: 404 });
    }
    if (!["PENDING", "UNDER_REVIEW"].includes(proof.status)) {
      await client.query("ROLLBACK");
      return NextResponse.json({ success: false, error: "This proof is not accepting reviewer assignments." }, { status: 409 });
    }

    const existing = await client.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM verification_assignments WHERE proof_request_id = $1 AND status IN ('ASSIGNED', 'SUBMITTED')",
      [proof.id],
    );
    const remaining = Math.max(0, Number(proof.reviewer_quorum) - Number(existing.rows[0].count));
    if (remaining === 0) {
      await client.query("COMMIT");
      return NextResponse.json({ success: true, assigned: 0, message: "The reviewer quorum is already assigned or completed." });
    }

    const candidates = await client.query<{ id: string }>(
      `SELECT u.id
       FROM users u
       WHERE u.id <> $1
         AND NOT EXISTS (
           SELECT 1 FROM verification_assignments va
           WHERE va.proof_request_id = $2 AND va.reviewer_id = u.id
         )
       ORDER BY u.reputation_score DESC, u.created_at ASC
       LIMIT $3
       FOR UPDATE SKIP LOCKED`,
      [proof.creator_id, proof.id, remaining],
    );

    for (const candidate of candidates.rows) {
      await client.query(
        "INSERT INTO verification_assignments (proof_request_id, reviewer_id, status, due_at) VALUES ($1, $2, 'ASSIGNED', now() + interval '48 hours') ON CONFLICT (proof_request_id, reviewer_id) DO NOTHING",
        [proof.id, candidate.id],
      );
    }

    if (candidates.rowCount && candidates.rowCount > 0) {
      await client.query("UPDATE proof_requests SET status = 'UNDER_REVIEW', updated_at = now() WHERE id = $1", [proof.id]);
    }
    await client.query("COMMIT");
    return NextResponse.json({
      success: true,
      assigned: candidates.rowCount ?? 0,
      required: Number(proof.reviewer_quorum),
      message: candidates.rowCount ? "Eligible reviewers assigned." : "No eligible independent reviewers are available yet.",
    });
  } catch {
    await client.query("ROLLBACK").catch(() => undefined);
    return NextResponse.json({ success: false, error: "Reviewer assignment failed." }, { status: 500 });
  } finally {
    client.release();
  }
}
