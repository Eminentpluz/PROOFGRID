import { NextResponse } from "next/server";
import { z } from "zod";
import { getDbPool } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function getPiUid(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!token) return null;
  const response = await fetch("https://api.minepi.com/v2/me", {
    headers: { Authorization: "Bearer " + token }, cache: "no-store",
  });
  if (!response.ok) return null;
  const identity = z.object({ uid: z.string().min(1) }).safeParse(await response.json());
  return identity.success ? identity.data.uid : null;
}

export async function GET(request: Request) {
  let uid: string | null;
  try { uid = await getPiUid(request); }
  catch { return NextResponse.json({ success: false, error: "Pi identity service is unavailable." }, { status: 502 }); }
  if (!uid) return NextResponse.json({ success: false, error: "Connect your Pi account to open your Evidence Library." }, { status: 401 });

  try {
    const result = await getDbPool().query(
      `SELECT e.id, e.proof_request_id AS "proofId", e.media_type AS "mediaType",
              e.byte_size AS "byteSize", e.content_sha256 AS "sha256",
              e.status AS "evidenceStatus", e.received_at AS "receivedAt",
              e.metadata, p.title AS "proofTitle", p.category,
              p.status AS "proofStatus"
       FROM evidence e
       JOIN users u ON u.id = e.contributor_id
       JOIN proof_requests p ON p.id = e.proof_request_id
       WHERE u.pi_uid = $1
         AND e.metadata->>'permanentlyDeletedAt' IS NULL
       ORDER BY (e.metadata->>'deletedAt') IS NOT NULL DESC, e.received_at DESC
       LIMIT 250`,
      [uid],
    );
    return NextResponse.json({
      success: true,
      evidence: result.rows.map((row) => ({
        ...row,
        fileName: row.metadata?.originalFileName ?? "Evidence file",
        deletedAt: row.metadata?.deletedAt ?? null,
      })),
    });
  } catch {
    return NextResponse.json({ success: false, error: "Evidence Library could not be loaded." }, { status: 503 });
  }
}
