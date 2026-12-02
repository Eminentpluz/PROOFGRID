import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const pool = getDbPool();
    const [counts, activity] = await Promise.all([
      pool.query(
        `SELECT
          (SELECT COUNT(*)::int FROM proof_requests) AS total_proofs,
          (SELECT COUNT(*)::int FROM proof_records WHERE status = 'VERIFIED') AS verified_proofs,
          (SELECT COUNT(*)::int FROM proof_requests WHERE status = 'UNDER_REVIEW') AS under_review,
          (SELECT COUNT(DISTINCT reviewer_id)::int FROM verification_assignments WHERE status = 'ASSIGNED') AS active_reviewers`
      ),
      pool.query(
        `SELECT event_type, reference_id, occurred_at, evidence_hash
         FROM (
           SELECT 'PROOF_SUBMITTED'::text AS event_type, id AS reference_id, created_at AS occurred_at, NULL::text AS evidence_hash
           FROM proof_requests
           UNION ALL
           SELECT 'EVIDENCE_INTEGRITY_VERIFIED', proof_request_id, COALESCE((metadata->>'integrityVerifiedAt')::timestamptz, received_at), content_sha256
           FROM evidence WHERE status = 'AVAILABLE'
           UNION ALL
           SELECT 'INDEPENDENT_REVIEW_SUBMITTED', va.proof_request_id, vs.submitted_at, NULL::text
           FROM verification_submissions vs
           JOIN verification_assignments va ON va.id = vs.assignment_id
           UNION ALL
           SELECT 'PROOF_PASSPORT_ISSUED', proof_request_id, COALESCE(issued_at, created_at), NULL::text
           FROM proof_records WHERE status = 'VERIFIED'
         ) events
         ORDER BY occurred_at DESC
         LIMIT 6`
      ),
    ]);

    const row = counts.rows[0] ?? {};
    return NextResponse.json({
      success: true,
      stats: {
        totalProofs: Number(row.total_proofs ?? 0),
        verifiedProofs: Number(row.verified_proofs ?? 0),
        underReview: Number(row.under_review ?? 0),
        activeReviewers: Number(row.active_reviewers ?? 0),
      },
      activity: activity.rows.map((event) => ({
        type: event.event_type,
        proofId: event.reference_id,
        occurredAt: event.occurred_at,
        evidenceHash: event.evidence_hash,
      })),
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json(
      { success: false, error: "Live network metrics are temporarily unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
