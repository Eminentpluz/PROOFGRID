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
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (!response.ok) return NextResponse.json({ success: false, error: "Pi could not verify your session. Sign in again." }, { status: 401 });
    const parsed = z.object({ uid: z.string().min(1), username: z.string().min(1) }).safeParse(await response.json());
    if (!parsed.success) return NextResponse.json({ success: false, error: "Pi returned an invalid identity response." }, { status: 502 });
    identity = parsed.data;
  } catch {
    return NextResponse.json({ success: false, error: "Pi identity service is temporarily unavailable." }, { status: 502 });
  }

  try {
    const pool = getDbPool();
    const result = await pool.query(
      `SELECT
         va.id AS assignment_id,
         va.status AS assignment_status,
         va.due_at,
         pr.id AS proof_id,
         pr.title,
         pr.description,
         pr.category,
         pr.scope,
         pr.evidence_notes,
         pr.status AS proof_status,
         pr.created_at,
         COALESCE(
           jsonb_agg(
             jsonb_build_object(
               'id', e.id,
               'mediaType', e.media_type,
               'byteSize', e.byte_size,
               'receivedAt', e.received_at
             ) ORDER BY e.received_at
           ) FILTER (WHERE e.id IS NOT NULL),
           '[]'::jsonb
         ) AS evidence
       FROM users u
       JOIN verification_assignments va ON va.reviewer_id = u.id
       JOIN proof_requests pr ON pr.id = va.proof_request_id
       LEFT JOIN evidence e ON e.proof_request_id = pr.id AND e.status = 'AVAILABLE'
       WHERE u.pi_uid = $1 AND va.status = 'ASSIGNED' AND pr.status = 'UNDER_REVIEW'
       GROUP BY va.id, pr.id
       ORDER BY va.due_at ASC NULLS LAST, va.assigned_at ASC
       LIMIT 100`,
      [identity.uid],
    );
    return NextResponse.json({ success: true, reviewer: identity.username, assignments: result.rows });
  } catch {
    return NextResponse.json({ success: false, error: "Reviewer queue is temporarily unavailable. Check database configuration." }, { status: 503 });
  }
}
