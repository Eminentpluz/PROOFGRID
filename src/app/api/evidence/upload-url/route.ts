import { NextResponse } from "next/server";
import { z } from "zod";
import { getDbPool } from "@/lib/db";
import { createEvidenceUpload } from "@/lib/evidence-vault";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 20 * 1024 * 1024;
const schema = z.object({
  accessToken: z.string().min(1).max(4096),
  proofId: z.string().uuid(),
  fileName: z.string().trim().min(1).max(180),
  mediaType: z.string().min(1).max(100),
  byteSize: z.number().int().positive().max(MAX_BYTES),
  sha256: z.string().regex(/^[a-f0-9]{64}$/i),
});

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: "Invalid evidence metadata.", fields: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  let uid: string;
  try {
    const response = await fetch("https://api.minepi.com/v2/me", {
      headers: { Authorization: "Bearer " + parsed.data.accessToken },
      cache: "no-store",
    });
    if (!response.ok) {
      return NextResponse.json({ success: false, error: "Pi session could not be verified." }, { status: 401 });
    }
    const identity = z.object({ uid: z.string().min(1) }).safeParse(await response.json());
    if (!identity.success) {
      return NextResponse.json({ success: false, error: "Invalid Pi identity response." }, { status: 502 });
    }
    uid = identity.data.uid;
  } catch {
    return NextResponse.json({ success: false, error: "Pi identity service is unavailable." }, { status: 502 });
  }

  let db;
  try {
    db = await getDbPool().connect();
  } catch {
    return NextResponse.json({ success: false, error: "Database is not configured." }, { status: 503 });
  }

  try {
    const owner = await db.query(
      "SELECT p.id, u.id AS contributor_id FROM proof_requests p JOIN users u ON u.id = p.creator_id WHERE p.id = $1 AND u.pi_uid = $2 AND p.status IN ('PENDING','UNDER_REVIEW')",
      [parsed.data.proofId, uid],
    );
    if (!owner.rowCount) {
      return NextResponse.json(
        { success: false, error: "Proof not found or you do not have permission to add evidence." },
        { status: 404 },
      );
    }

    const signed = await createEvidenceUpload({
      proofId: parsed.data.proofId,
      mediaType: parsed.data.mediaType,
      byteSize: parsed.data.byteSize,
      sha256: parsed.data.sha256,
    });

    // A retry must reuse the original evidence row and storage key. The unique
    // (proof, contributor, SHA-256) constraint makes this idempotent.
    const evidence = await db.query(
      `INSERT INTO evidence
         (proof_request_id, contributor_id, storage_key, content_sha256, media_type, byte_size, metadata, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,'UPLOADING')
       ON CONFLICT (proof_request_id, contributor_id, content_sha256)
       DO UPDATE SET
         storage_key = CASE
           WHEN evidence.metadata ? 'permanentlyDeletedAt' THEN EXCLUDED.storage_key
           ELSE evidence.storage_key
         END,
         status = CASE
           WHEN evidence.metadata ? 'permanentlyDeletedAt' OR evidence.status IN ('UPLOADING','QUARANTINED') THEN 'UPLOADING'::evidence_status
           ELSE evidence.status
         END,
         metadata = CASE
           WHEN evidence.metadata ? 'permanentlyDeletedAt' OR evidence.status IN ('UPLOADING','QUARANTINED') THEN EXCLUDED.metadata
           ELSE evidence.metadata - 'deletedAt' - 'deletedBy'
         END
       RETURNING id, received_at, status`,
      [
        parsed.data.proofId,
        owner.rows[0].contributor_id,
        signed.key,
        parsed.data.sha256.toLowerCase(),
        parsed.data.mediaType,
        parsed.data.byteSize,
        JSON.stringify({ originalFileName: parsed.data.fileName }),
      ],
    );

    const record = evidence.rows[0];
    if (record.status === "REJECTED") {
      return NextResponse.json(
        { success: false, error: "This evidence was rejected and cannot be retried. Attach a different file." },
        { status: 409 },
      );
    }

    return NextResponse.json({
      success: true,
      evidence: { id: record.id, receivedAt: record.received_at, status: record.status },
      alreadyAvailable: record.status === "AVAILABLE",
      upload: { method: "POST" },
    }, { status: record.status === "AVAILABLE" ? 200 : 201 });
  } catch (error) {
    console.error("[evidence-init] failed", {
      proofId: parsed.data.proofId,
      error: error instanceof Error ? { name: error.name, message: error.message, code: (error as Error & { code?: string }).code } : String(error),
    });
    const message = error instanceof Error ? error.message : "";
    return NextResponse.json(
      { success: false, error: message.includes("not configured") ? message : "Evidence upload could not be initialized." },
      { status: message.includes("not configured") ? 503 : 500 },
    );
  } finally {
    db.release();
  }
}
