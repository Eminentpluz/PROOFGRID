import { NextResponse } from "next/server";
import { z } from "zod";
import { getDbPool } from "@/lib/db";
import { createEvidenceDownload } from "@/lib/evidence-vault";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ evidenceId: string }> }) {
  const { evidenceId } = await context.params;
  if (!z.string().uuid().safeParse(evidenceId).success) {
    return NextResponse.json({ success: false, error: "Invalid evidence ID." }, { status: 400 });
  }
  const authorization = request.headers.get("authorization") ?? "";
  const accessToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!accessToken || accessToken.length > 4096) {
    return NextResponse.json({ success: false, error: "Pi sign-in is required." }, { status: 401 });
  }

  let uid: string;
  try {
    const response = await fetch("https://api.minepi.com/v2/me", {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (!response.ok) return NextResponse.json({ success: false, error: "Pi could not verify your session. Sign in again." }, { status: 401 });
    const parsed = z.object({ uid: z.string().min(1) }).safeParse(await response.json());
    if (!parsed.success) return NextResponse.json({ success: false, error: "Pi returned an invalid identity response." }, { status: 502 });
    uid = parsed.data.uid;
  } catch {
    return NextResponse.json({ success: false, error: "Pi identity service is temporarily unavailable." }, { status: 502 });
  }

  try {
    const pool = getDbPool();
    const result = await pool.query<{ storage_key: string }>(
      `SELECT e.storage_key
       FROM evidence e
       JOIN proof_requests pr ON pr.id = e.proof_request_id
       JOIN verification_assignments va ON va.proof_request_id = pr.id
       JOIN users u ON u.id = va.reviewer_id
       WHERE e.id = $1 AND e.status = 'AVAILABLE'
         AND u.pi_uid = $2 AND va.status = 'ASSIGNED' AND pr.status = 'UNDER_REVIEW'
       LIMIT 1`,
      [evidenceId, uid],
    );
    if (!result.rows[0]) return NextResponse.json({ success: false, error: "Evidence is unavailable or you are not assigned to review this claim." }, { status: 404 });
    const signed = await createEvidenceDownload(result.rows[0].storage_key);
    return NextResponse.json({ success: true, url: signed.url, expiresIn: signed.expiresIn }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ success: false, error: "Private evidence storage is unavailable." }, { status: 503 });
  }
}
