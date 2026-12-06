import { NextResponse } from "next/server";
import { z } from "zod";
import { getDbPool } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  const accessToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!accessToken || accessToken.length > 4096) {
    return NextResponse.json({ success: false, error: "Pi sign-in is required." }, { status: 401 });
  }

  let identity: { uid: string; username: string };
  try {
    const response = await fetch("https://api.minepi.com/v2/me", {
      headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store",
    });
    if (!response.ok) return NextResponse.json({ success: false, error: "Pi could not verify your session. Sign in again." }, { status: 401 });
    const parsed = z.object({ uid: z.string().min(1), username: z.string().min(1) }).safeParse(await response.json());
    if (!parsed.success) return NextResponse.json({ success: false, error: "Pi returned an invalid identity response." }, { status: 502 });
    identity = parsed.data;
  } catch {
    return NextResponse.json({ success: false, error: "Pi identity service is temporarily unavailable." }, { status: 502 });
  }

  const pool = getDbPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const user = await client.query<{ id: string }>(
      `INSERT INTO users (pi_uid, display_name) VALUES ($1, $2)
       ON CONFLICT (pi_uid) DO UPDATE SET display_name = EXCLUDED.display_name, updated_at = now()
       RETURNING id`, [identity.uid, identity.username],
    );
    const reviewerId = user.rows[0].id;
    await client.query(
      `INSERT INTO reviewer_profiles (user_id, enabled) VALUES ($1, TRUE)
       ON CONFLICT (user_id) DO NOTHING`, [reviewerId],
    );
    const profile = await client.query<{ enabled: boolean }>(
      "SELECT enabled FROM reviewer_profiles WHERE user_id = $1", [reviewerId],
    );
    if (!profile.rows[0]?.enabled) {
      await client.query("COMMIT");
      return NextResponse.json({ success: true, reviewer: identity.username, reviewerEnabled: false, assignments: [], notice: "Reviewer access is currently disabled for this account. Contact a PROOFGRID moderator if you believe this is a mistake." });
    }

    // Registering for the reviewer workspace opts this Pi account into independent review.
    // Backfill eligible pending claims so older claims are not stranded.
    const pending = await client.query<{ id: string }>(
      `SELECT pr.id FROM proof_requests pr
       WHERE pr.status IN ('PENDING', 'UNDER_REVIEW') AND pr.creator_id <> $1
         AND (SELECT COUNT(*) FROM verification_assignments existing WHERE existing.proof_request_id = pr.id AND existing.status IN ('ASSIGNED', 'SUBMITTED')) < pr.reviewer_quorum
         AND NOT EXISTS (SELECT 1 FROM verification_assignments va WHERE va.proof_request_id = pr.id AND va.reviewer_id = $1)
       ORDER BY pr.created_at ASC LIMIT 20 FOR UPDATE SKIP LOCKED`, [reviewerId],
    );
    for (const proof of pending.rows) {
      await client.query(
        "INSERT INTO verification_assignments (proof_request_id, reviewer_id, status, due_at) VALUES ($1, $2, 'ASSIGNED', now() + interval '48 hours') ON CONFLICT (proof_request_id, reviewer_id) DO NOTHING",
        [proof.id, reviewerId],
      );
      await client.query("UPDATE proof_requests SET status = 'UNDER_REVIEW', updated_at = now() WHERE id = $1 AND status = 'PENDING'", [proof.id]);
    }
    await client.query("COMMIT");

    const result = await pool.query(
      `SELECT va.id AS assignment_id, va.status AS assignment_status, va.due_at,
              pr.id AS proof_id, pr.title, pr.description, pr.category, pr.scope,
              pr.evidence_notes, pr.status AS proof_status, pr.created_at,
              COALESCE(jsonb_agg(jsonb_build_object(
                'id', e.id, 'mediaType', e.media_type, 'byteSize', e.byte_size, 'receivedAt', e.received_at
              ) ORDER BY e.received_at) FILTER (WHERE e.id IS NOT NULL), '[]'::jsonb) AS evidence
       FROM users u JOIN verification_assignments va ON va.reviewer_id = u.id
       JOIN proof_requests pr ON pr.id = va.proof_request_id
       LEFT JOIN evidence e ON e.proof_request_id = pr.id AND e.status = 'AVAILABLE'
       WHERE u.pi_uid = $1 AND va.status = 'ASSIGNED' AND pr.status = 'UNDER_REVIEW'
       GROUP BY va.id, pr.id ORDER BY va.due_at ASC NULLS LAST, va.assigned_at ASC LIMIT 100`,
      [identity.uid],
    );
    return NextResponse.json({ success: true, reviewer: identity.username, assignments: result.rows });
  } catch {
    await client.query("ROLLBACK").catch(() => undefined);
    return NextResponse.json({ success: false, error: "Reviewer queue is temporarily unavailable. Confirm the reviewer database migration has been applied." }, { status: 503 });
  } finally { client.release(); }
}
