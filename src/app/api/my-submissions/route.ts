import { NextResponse } from "next/server";
import { z } from "zod";
import { getDbPool } from "@/lib/db";
import { createEvidenceDownload } from "@/lib/evidence-vault";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function identity(request: Request) {
  const token = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const response = await fetch("https://api.minepi.com/v2/me", { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
  if (!response.ok) return null;
  const parsed = z.object({ uid: z.string().min(1), username: z.string().min(1) }).safeParse(await response.json());
  return parsed.success ? parsed.data : null;
}

export async function GET(request: Request) {
  let user: { uid: string; username: string } | null;
  try { user = await identity(request); } catch { return NextResponse.json({ success: false, error: "Pi identity service is unavailable." }, { status: 502 }); }
  if (!user) return NextResponse.json({ success: false, error: "Sign in with Pi to view your submissions." }, { status: 401 });
  try {
    const result = await getDbPool().query(
      \`SELECT p.id, p.title, p.description, p.category, p.scope, p.evidence_notes, p.status, p.created_at, p.updated_at,
        (SELECT COUNT(*)::int FROM evidence e WHERE e.proof_request_id = p.id AND e.metadata->>'permanentlyDeletedAt' IS NULL) AS evidence_count,
        (SELECT json_build_object('passport_code', pr.passport_code, 'status', pr.status, 'outcome_summary', pr.outcome_summary)
         FROM proof_records pr WHERE pr.proof_request_id = p.id LIMIT 1) AS passport
       FROM proof_requests p JOIN users u ON u.id = p.creator_id
       WHERE u.pi_uid = $1 ORDER BY p.created_at DESC LIMIT 100\`,
      [user.uid],
    );
    const proofs = await Promise.all(result.rows.map(async (proof) => {
      const evidenceResult = await getDbPool().query(
        \`SELECT id, content_sha256, media_type, byte_size, received_at, status, metadata
         FROM evidence WHERE proof_request_id = $1 AND metadata->>'permanentlyDeletedAt' IS NULL ORDER BY received_at ASC\`,
        [proof.id],
      );
      const evidence = await Promise.all(evidenceResult.rows.map(async (item) => {
        let downloadUrl: string | null = null;
        if (item.status === "AVAILABLE" && !item.metadata?.deletedAt) {
          try { downloadUrl = (await createEvidenceDownload((await getDbPool().query("SELECT storage_key FROM evidence WHERE id = $1", [item.id])).rows[0].storage_key)).url; } catch { downloadUrl = null; }
        }
        return { id: item.id, sha256: item.content_sha256, mediaType: item.media_type, byteSize: Number(item.byte_size), receivedAt: item.received_at, status: item.status, fileName: item.metadata?.originalFileName ?? "Evidence file", downloadUrl };
      }));
      return { ...proof, evidence };
    }));
    return NextResponse.json({ success: true, username: user.username, proofs }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ success: false, error: "Your submissions could not be loaded." }, { status: 503 });
  }
}
