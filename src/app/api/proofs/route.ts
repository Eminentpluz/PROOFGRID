import { NextResponse } from "next/server";
import { z } from "zod";
import { getDbPool } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const submissionSchema = z.object({
  accessToken: z.string().min(1).max(4096),
  title: z.string().trim().min(5).max(160),
  description: z.string().trim().min(20).max(5000),
  category: z.enum(["INFRASTRUCTURE", "ESSENTIAL_SERVICES", "LOCAL_COMMERCE", "PUBLIC_PROJECTS"]),
  location: z.string().trim().min(3).max(240),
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

    const proof = await client.query<{ id: string; status: string; created_at: string }>(
      `INSERT INTO proof_requests
       (creator_id, title, description, category, scope, evidence_requirements, status)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, 'PENDING')
       RETURNING id, status, created_at`,
      [
        user.rows[0].id,
        parsed.data.title,
        parsed.data.description,
        parsed.data.category,
        JSON.stringify({ location: parsed.data.location, observedAt: parsed.data.observedAt }),
        JSON.stringify([{ type: "SUPPORTING_EVIDENCE", notes: parsed.data.evidenceNotes, binaryUpload: "NOT_YET_ATTACHED" }]),
      ],
    );
    await client.query("COMMIT");

    return NextResponse.json({
      success: true,
      proof: {
        id: proof.rows[0].id,
        status: proof.rows[0].status,
        createdAt: proof.rows[0].created_at,
      },
      notice: "Your claim is registered. Supporting file upload and reviewer assignment are not yet enabled.",
    }, { status: 201 });
  } catch {
    await client.query("ROLLBACK").catch(() => undefined);
    return NextResponse.json({ success: false, error: "The proof could not be saved. Please try again." }, { status: 500 });
  } finally {
    client.release();
  }
}
