import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { z } from "zod";
import { getDbPool } from "@/lib/db";
import { storeEvidenceObject, validateEvidence } from "@/lib/evidence-vault";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function errorDetails(error: unknown) {
  if (error instanceof Error) {
    const value = error as Error & { name?: string; Code?: string; code?: string; $metadata?: { httpStatusCode?: number } };
    return { name: value.name, message: value.message, code: value.code ?? value.Code, httpStatusCode: value.$metadata?.httpStatusCode };
  }
  return { message: String(error) };
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ success: false, error: "Invalid evidence ID." }, { status: 400 });
  }

  let form: FormData;
  try { form = await request.formData(); }
  catch { return NextResponse.json({ success: false, error: "Upload form could not be read." }, { status: 400 }); }

  const accessToken = form.get("accessToken");
  const file = form.get("file");
  if (typeof accessToken !== "string" || !accessToken || !(file instanceof File)) {
    return NextResponse.json({ success: false, error: "Pi session and an evidence file are required." }, { status: 400 });
  }

  let uid: string;
  try {
    const response = await fetch("https://api.minepi.com/v2/me", {
      headers: { Authorization: "Bearer " + accessToken }, cache: "no-store",
    });
    if (!response.ok) return NextResponse.json({ success: false, error: "Pi session could not be verified." }, { status: 401 });
    const identity = z.object({ uid: z.string().min(1) }).safeParse(await response.json());
    if (!identity.success) return NextResponse.json({ success: false, error: "Invalid Pi identity response." }, { status: 502 });
    uid = identity.data.uid;
  } catch {
    return NextResponse.json({ success: false, error: "Pi identity service is unavailable." }, { status: 502 });
  }

  let db;
  try { db = await getDbPool().connect(); }
  catch { return NextResponse.json({ success: false, error: "Database is not configured." }, { status: 503 }); }

  try {
    const row = await db.query(
      "SELECT e.id, e.storage_key, e.content_sha256, e.media_type, e.byte_size, p.id AS proof_id FROM evidence e JOIN users u ON u.id = e.contributor_id JOIN proof_requests p ON p.id = e.proof_request_id WHERE e.id = $1 AND u.pi_uid = $2 AND e.status = 'UPLOADING'",
      [id, uid],
    );
    if (!row.rowCount) return NextResponse.json({ success: false, error: "Pending evidence not found or access denied." }, { status: 404 });

    const expected = row.rows[0];
    const bytes = Buffer.from(await file.arrayBuffer());
    const digest = createHash("sha256").update(bytes).digest("hex");
    const metadata = { mediaType: file.type || expected.media_type, byteSize: bytes.byteLength, sha256: digest };
    try { validateEvidence(metadata); }
    catch (error) {
      return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Unsupported evidence file." }, { status: 400 });
    }
    if (metadata.mediaType !== expected.media_type || metadata.byteSize !== Number(expected.byte_size) || digest !== String(expected.content_sha256).toLowerCase()) {
      return NextResponse.json({ success: false, error: "The selected file does not match the evidence record. Select the same file again." }, { status: 422 });
    }

    await storeEvidenceObject({
      key: expected.storage_key, proofId: expected.proof_id, mediaType: metadata.mediaType,
      byteSize: metadata.byteSize, sha256: metadata.sha256, body: bytes,
    });
    console.info("[evidence-upload] stored", { evidenceId: id, byteSize: metadata.byteSize, mediaType: metadata.mediaType });
    return NextResponse.json({ success: true, uploaded: true });
  } catch (error) {
    console.error("[evidence-upload] failed", { evidenceId: id, ...errorDetails(error) });
    return NextResponse.json({ success: false, error: "Private storage could not accept the file. Please try again." }, { status: 503 });
  } finally {
    db.release();
  }
}
