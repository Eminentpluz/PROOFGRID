import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDbPool } from "@/lib/db";
import { calculateConsensus, CONSENSUS_POLICY_VERSION, type ReviewDecision } from "@/lib/consensus";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const submissionSchema = z.object({
  accessToken: z.string().min(1).max(4096),
  decision: z.enum(["CONFIRM", "REJECT", "INCONCLUSIVE"]),
  rationale: z.string().trim().min(10).max(3000),
  evidenceReferences: z.array(z.string().uuid()).max(30).default([]),
});

export async function POST(request: Request, context: { params: Promise<{ assignmentId: string }> }) {
  const { assignmentId } = await context.params;
  if (!z.string().uuid().safeParse(assignmentId).success) {
    return NextResponse.json({ success: false, error: "Invalid assignment ID." }, { status: 400 });
  }

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ success: false, error: "Invalid JSON body." }, { status: 400 }); }

  const parsed = submissionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: "Check the review details and try again.", fields: parsed.error.flatten().fieldErrors }, { status: 400 });
  }

  let identity: { uid: string; username: string };
  try {
    const response = await fetch("https://api.minepi.com/v2/me", {
      headers: { Authorization: `Bearer ${parsed.data.accessToken}` },
      cache: "no-store",
    });
    if (!response.ok) return NextResponse.json({ success: false, error: "Pi could not verify your session. Sign in again." }, { status: 401 });
    const result = z.object({ uid: z.string().min(1), username: z.string().min(1) }).safeParse(await response.json());
    if (!result.success) return NextResponse.json({ success: false, error: "Pi returned an invalid identity response." }, { status: 502 });
    identity = result.data;
  } catch {
    return NextResponse.json({ success: false, error: "Pi identity service is temporarily unavailable." }, { status: 502 });
  }

  const pool = getDbPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const userResult = await client.query<{ id: string }>(
      `INSERT INTO users (pi_uid, display_name) VALUES ($1, $2)
       ON CONFLICT (pi_uid) DO UPDATE SET display_name = EXCLUDED.display_name, updated_at = now()
       RETURNING id`,
      [identity.uid, identity.username],
    );
    const reviewerId = userResult.rows[0].id;

    const assignmentResult = await client.query<{
      id: string; reviewer_id: string; creator_id: string; proof_request_id: string; proof_status: string;
    }>(
      `SELECT va.id, va.reviewer_id, pr.creator_id, pr.id AS proof_request_id, pr.status AS proof_status
       FROM verification_assignments va
       JOIN proof_requests pr ON pr.id = va.proof_request_id
       WHERE va.id = $1
       FOR UPDATE OF va, pr`,
      [assignmentId],
    );
    const assignment = assignmentResult.rows[0];
    if (!assignment) {
      await client.query("ROLLBACK");
      return NextResponse.json({ success: false, error: "Reviewer assignment not found." }, { status: 404 });
    }
    if (assignment.reviewer_id !== reviewerId) {
      await client.query("ROLLBACK");
      return NextResponse.json({ success: false, error: "This assignment belongs to another reviewer." }, { status: 403 });
    }
    if (assignment.creator_id === reviewerId) {
      await client.query("ROLLBACK");
      return NextResponse.json({ success: false, error: "Claim creators cannot review their own claims." }, { status: 403 });
    }
    if (assignment.proof_status !== "UNDER_REVIEW") {
      await client.query("ROLLBACK");
      return NextResponse.json({ success: false, error: "This proof is not currently under review." }, { status: 409 });
    }

    const assignmentStatus = await client.query<{ status: string }>(
      "SELECT status FROM verification_assignments WHERE id = $1",
      [assignmentId],
    );
    if (assignmentStatus.rows[0]?.status !== "ASSIGNED") {
      await client.query("ROLLBACK");
      return NextResponse.json({ success: false, error: "This assignment has already been submitted or closed." }, { status: 409 });
    }

    if (parsed.data.evidenceReferences.length) {
      const refs = await client.query<{ id: string }>(
        "SELECT id FROM evidence WHERE proof_request_id = $1 AND id = ANY($2::uuid[]) AND status = 'AVAILABLE'",
        [assignment.proof_request_id, parsed.data.evidenceReferences],
      );
      if (refs.rowCount !== parsed.data.evidenceReferences.length) {
        await client.query("ROLLBACK");
        return NextResponse.json({ success: false, error: "Evidence references must belong to this proof and be available." }, { status: 400 });
      }
    }

    await client.query(
      "INSERT INTO verification_submissions (assignment_id, decision, rationale, evidence_references, policy_version) VALUES ($1, $2::review_decision, $3, $4::jsonb, $5)",
      [assignmentId, parsed.data.decision, parsed.data.rationale, JSON.stringify(parsed.data.evidenceReferences), CONSENSUS_POLICY_VERSION],
    );
    await client.query("UPDATE verification_assignments SET status = 'SUBMITTED' WHERE id = $1", [assignmentId]);

    const reviews = await client.query<{ reviewer_id: string; decision: ReviewDecision }>(
      `SELECT va.reviewer_id, vs.decision
       FROM verification_submissions vs
       JOIN verification_assignments va ON va.id = vs.assignment_id
       WHERE va.proof_request_id = $1
       ORDER BY vs.submitted_at ASC`,
      [assignment.proof_request_id],
    );
    const consensus = calculateConsensus(reviews.rows.map((row) => ({ reviewerId: row.reviewer_id, decision: row.decision })));

    if (consensus.outcome === "VERIFIED" || consensus.outcome === "REJECTED" || consensus.outcome === "INCONCLUSIVE") {
      await client.query(
        "UPDATE proof_requests SET status = $2::proof_status, updated_at = now() WHERE id = $1",
        [assignment.proof_request_id, consensus.outcome],
      );

      if (consensus.outcome === "VERIFIED") {
        const evidence = await client.query<{ content_sha256: string }>(
          "SELECT content_sha256 FROM evidence WHERE proof_request_id = $1 AND status = 'AVAILABLE' ORDER BY received_at ASC",
          [assignment.proof_request_id],
        );
        const passportCode = `PG-${randomBytes(8).toString("hex").toUpperCase()}`;
        await client.query(
          `INSERT INTO proof_records (proof_request_id, passport_code, status, policy_version, outcome_summary, reviewer_count, evidence_hashes, issued_at)
           VALUES ($1, $2, 'VERIFIED', $3, $4, $5, $6::jsonb, now())
           ON CONFLICT (proof_request_id) DO NOTHING`,
          [assignment.proof_request_id, passportCode, CONSENSUS_POLICY_VERSION, consensus.reason, consensus.completedReviews, JSON.stringify(evidence.rows.map((row) => row.content_sha256))],
        );
      }
    }

    await client.query("COMMIT");
    return NextResponse.json({
      success: true,
      review: { assignmentId, decision: parsed.data.decision },
      consensus: {
        outcome: consensus.outcome,
        completedReviews: consensus.completedReviews,
        requiredReviews: consensus.requiredReviews,
        counts: consensus.counts,
        policyVersion: consensus.policyVersion,
        reason: consensus.reason,
      },
    }, { status: 201 });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    if (error instanceof Error && error.message.includes("duplicate key")) {
      return NextResponse.json({ success: false, error: "A review has already been submitted for this assignment." }, { status: 409 });
    }
    return NextResponse.json({ success: false, error: "Review submission failed." }, { status: 500 });
  } finally {
    client.release();
  }
}
