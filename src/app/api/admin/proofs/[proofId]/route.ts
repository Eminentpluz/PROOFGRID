import { NextResponse } from "next/server";
import { z } from "zod";
import { getDbPool } from "@/lib/db";
import { getAdminRole, getBearerToken, verifyPiAccessToken } from "@/lib/admin-auth";
import { createEvidenceDownload } from "@/lib/evidence-vault";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ proofId: string }> }) {
  const { proofId } = await context.params;
  if (!z.string().uuid().safeParse(proofId).success) {
    return NextResponse.json({ success: false, error: "Invalid proof ID." }, { status: 400 });
  }

  const identity = await verifyPiAccessToken(getBearerToken(request));
  if (!identity) return NextResponse.json({ success: false, error: "A valid Pi sign-in is required." }, { status: 401 });
  const role = await getAdminRole(identity);
  if (!role) return NextResponse.json({ success: false, error: "This Pi account is not authorised for the Admin Panel." }, { status: 403 });

  try {
    const pool = getDbPool();
    const [proofResult, evidenceResult, reviewsResult, passportResult] = await Promise.all([
      pool.query(
        `SELECT pr.id, pr.title, pr.description, pr.category, pr.scope, pr.evidence_requirements,
                pr.evidence_notes, pr.status, pr.reviewer_quorum, pr.deadline_at, pr.expires_at,
                pr.created_at, pr.updated_at, u.display_name AS creator, u.pi_uid AS creator_pi_uid
         FROM proof_requests pr JOIN users u ON u.id = pr.creator_id
         WHERE pr.id = $1 LIMIT 1`,
        [proofId],
      ),
      pool.query(
        `SELECT id, storage_key, content_sha256, media_type, byte_size, captured_at,
                received_at, metadata, status
         FROM evidence WHERE proof_request_id = $1 ORDER BY received_at ASC`,
        [proofId],
      ),
      pool.query(
        `SELECT va.id AS assignment_id, va.status AS assignment_status, va.assigned_at, va.due_at,
                reviewer.display_name AS reviewer, reviewer.pi_uid AS reviewer_pi_uid,
                vs.decision, vs.rationale, vs.evidence_references, vs.policy_version, vs.submitted_at
         FROM verification_assignments va
         JOIN users reviewer ON reviewer.id = va.reviewer_id
         LEFT JOIN verification_submissions vs ON vs.assignment_id = va.id
         WHERE va.proof_request_id = $1
         ORDER BY va.assigned_at ASC`,
        [proofId],
      ),
      pool.query(
        `SELECT passport_code, status, policy_version, outcome_summary, reviewer_count,
                evidence_hashes, issued_at, expires_at, revoked_at
         FROM proof_records WHERE proof_request_id = $1 LIMIT 1`,
        [proofId],
      ),
    ]);

    if (!proofResult.rowCount) return NextResponse.json({ success: false, error: "Submitted proof not found." }, { status: 404 });

    const evidence = await Promise.all(evidenceResult.rows.map(async (item) => {
      if (item.status !== "AVAILABLE") return { ...item, downloadUrl: null, downloadExpiresIn: null };
      try {
        const signed = await createEvidenceDownload(item.storage_key);
        return { ...item, storage_key: undefined, downloadUrl: signed.url, downloadExpiresIn: signed.expiresIn };
      } catch {
        return { ...item, storage_key: undefined, downloadUrl: null, downloadExpiresIn: null };
      }
    }));

    return NextResponse.json({
      success: true,
      identity: { username: identity.username, role },
      proof: proofResult.rows[0],
      evidence,
      reviews: reviewsResult.rows,
      passport: passportResult.rows[0] ?? null,
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ success: false, error: "The submitted application could not be loaded." }, { status: 503 });
  }
}
