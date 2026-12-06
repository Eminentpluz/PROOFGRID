import { NextResponse } from "next/server";
import { z } from "zod";
import { getDbPool } from "@/lib/db";
import { inspectStoredEvidence } from "@/lib/evidence-vault";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ success: false, error: "Invalid JSON body." }, { status: 400 }); }
  const parsed = z.object({ accessToken: z.string().min(1).max(4096) }).safeParse(body);
  if (!parsed.success) return NextResponse.json({ success: false, error: "Pi access token is required." }, { status: 400 });
  let uid: string;
  try {
    const response = await fetch("https://api.minepi.com/v2/me", { headers: { Authorization: "Bearer " + parsed.data.accessToken }, cache: "no-store" });
    if (!response.ok) return NextResponse.json({ success: false, error: "Pi session could not be verified." }, { status: 401 });
    const identity = z.object({ uid: z.string().min(1) }).safeParse(await response.json());
    if (!identity.success) return NextResponse.json({ success: false, error: "Invalid Pi identity response." }, { status: 502 });
    uid = identity.data.uid;
  } catch { return NextResponse.json({ success: false, error: "Pi identity service is unavailable." }, { status: 502 }); }
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ success: false, error: "Invalid evidence ID." }, { status: 400 });
  let db;
  try { db = await getDbPool().connect(); } catch { return NextResponse.json({ success: false, error: "Database is not configured." }, { status: 503 }); }
  try {
    const row = await db.query("SELECT e.id, e.storage_key, e.content_sha256, e.media_type, e.byte_size FROM evidence e JOIN users u ON u.id = e.contributor_id WHERE e.id = $1 AND u.pi_uid = $2 AND e.status = 'UPLOADING'", [id, uid]);
    if (!row.rowCount) return NextResponse.json({ success: false, error: "Pending evidence not found." }, { status: 404 });
    const stored = await inspectStoredEvidence(row.rows[0].storage_key);
    const expected = row.rows[0];
    const checksum = Buffer.from(expected.content_sha256, "hex").toString("base64");
    if (stored.byteSize !== Number(expected.byte_size) || stored.mediaType !== expected.media_type || stored.sha256 !== checksum) {
      await db.query("UPDATE evidence SET status = 'QUARANTINED' WHERE id = $1", [id]);
      return NextResponse.json({ success: false, error: "Uploaded file failed integrity checks and has been quarantined." }, { status: 422 });
    }
    await db.query("UPDATE evidence SET status = 'AVAILABLE', metadata = metadata || jsonb_build_object('integrityVerifiedAt', now()) WHERE id = $1", [id]);
    return NextResponse.json({ success: true, evidence: { id, status: "AVAILABLE", sha256: expected.content_sha256, byteSize: Number(expected.byte_size), mediaType: expected.media_type } });
  } catch (error) { console.error("[evidence-complete] failed", { evidenceId: id, error: error instanceof Error ? { name: error.name, message: error.message, code: (error as Error & { code?: string }).code } : String(error) }); return NextResponse.json({ success: false, error: "Evidence could not be verified. Retry after upload completes." }, { status: 503 }); }
  finally { db.release(); }
}
