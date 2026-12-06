import { NextResponse } from "next/server";
import { z } from "zod";
import { getDbPool } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const submissionSchema = z.object({
  accessToken: z.string().min(1).max(4096),
  title: z.string().trim().min(5).max(160),
  description: z.string().trim().min(20).max(5000),
  // Categories are intentionally open text so new Web3 verticals can be added without a DB migration.
  category: z.string().trim().min(2).max(80).regex(/^[\p{L}\p{N}][\p{L}\p{N}\s&/().:_-]*$/u, "Enter a valid category name."),
  location: z.string().trim().min(3).max(240),
  sourceUrl: z.string().trim().max(2048).refine((value) => value === "" || /^https?:\/\//i.test(value), "Use a valid http or https URL.").optional().default(""),
  observedAt: z.string().datetime({ offset: true }),
  evidenceNotes: z.string().trim().min(10).max(1500),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = submissionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({
      success: false,
      error: "Check the claim details and try again.",
      fields: parsed.error.flatten().fieldErrors,
    }, { status: 400 });
  }

  let pioneer: { uid: string; username: string };
  try {
    const piResponse = await fetch("https://api.minepi.com/v2/me", {
      headers: { Authorization: `Bearer ${parsed.data.accessToken}` },
      cache: "no-store",
    });
    if (!piResponse.ok) {
      return NextResponse.json({ success: false, error: "Pi could not verify your session. Sign in again." }, { status: 401 });
    }
    const identity = z.object({ uid: z.string().min(1), username: z.string().min(1) }).safeParse(await piResponse.json());
    if (!identity.success) {
      return NextResponse.json({ success: false, error: "Pi returned an invalid identity response." }, { status: 502 });
    }
    pioneer = identity.data;
  } catch {
    return NextResponse.json({ success: false, error: "Pi identity service is temporarily unavailable." }, { status: 502 });
  }

  let client;
  try {
    const pool = getDbPool();
    client = await pool.connect();
  } catch {
    return NextResponse.json({ success: false, error: "Proof submission is not enabled yet. Database configuration is required." }, { status: 503 });
  }

  try {
    await client.query("BEGIN");
    const user = await client.query<{ id: string }>(
      `INSERT INTO users (pi_uid, display_name)
       VALUES ($1, $2)
       ON CONFLICT (pi_uid) DO UPDATE
       SET display_name = EXCLUDED.display_name, updated_at = now()
       RETURNING id`,
      [pioneer.uid, pioneer.username],
    );

    const proof = await client.query<{ id: string; status: string; created_at: string; reviewer_quorum: number }>(
      `INSERT INTO proof_requests
       (creator_id, title, description, category, scope, evidence_requirements, evidence_notes, status)
       VALUES ($1, $2, $3, $4, $5::jsonb, '[]'::jsonb, $6, 'PENDING')
       RETURNING id, status, created_at, reviewer_quorum`,
      [
        user.rows[0].id,
        parsed.data.title,
        parsed.data.description,
        parsed.data.category,
        JSON.stringify({ location: parsed.data.location, observedAt: parsed.data.observedAt, sourceUrl: parsed.data.sourceUrl || null }),
        parsed.data.evidenceNotes,
      ],
    );
    const reviewerCandidates = await client.query<{ id: string }>(
      `SELECT u.id
       FROM users u
       JOIN reviewer_profiles rp ON rp.user_id = u.id AND rp.enabled = TRUE
       WHERE u.id <> $1
         AND NOT EXISTS (
           SELECT 1 FROM verification_assignments va
           WHERE va.proof_request_id = $2 AND va.reviewer_id = u.id
         )
       ORDER BY u.reputation_score DESC, u.created_at ASC
       LIMIT $3
       FOR UPDATE OF u SKIP LOCKED`,
      [user.rows[0].id, proof.rows[0].id, proof.rows[0].reviewer_quorum],
    );

    for (const candidate of reviewerCandidates.rows) {
      await client.query(
        "INSERT INTO verification_assignments (proof_request_id, reviewer_id, status, due_at) VALUES ($1, $2, 'ASSIGNED', now() + interval '48 hours') ON CONFLICT (proof_request_id, reviewer_id) DO NOTHING",
        [proof.rows[0].id, candidate.id],
      );
    }

    const assignedCount = reviewerCandidates.rowCount ?? 0;
    if (assignedCount > 0) {
      await client.query(
        "UPDATE proof_requests SET status = 'UNDER_REVIEW', updated_at = now() WHERE id = $1",
        [proof.rows[0].id],
      );
    }
    await client.query("COMMIT");

    return NextResponse.json({
      success: true,
      proof: {
        id: proof.rows[0].id,
        status: assignedCount > 0 ? "UNDER_REVIEW" : proof.rows[0].status,
        createdAt: proof.rows[0].created_at,
      },
      reviewerAssignment: {
        assigned: assignedCount,
        required: Number(proof.rows[0].reviewer_quorum),
      },
      notice: assignedCount > 0
        ? "Your claim is registered. Independent reviewers have been assigned. You can now attach supporting evidence through the private Evidence Vault."
        : "Your claim is registered. No eligible independent reviewers are available yet. You can attach supporting evidence through the private Evidence Vault; the claim remains pending until reviewers are available.",
    }, { status: 201 });
  } catch {
    await client.query("ROLLBACK").catch(() => undefined);
    return NextResponse.json({ success: false, error: "The proof could not be saved. Please try again." }, { status: 500 });
  } finally {
    client.release();
  }
}
