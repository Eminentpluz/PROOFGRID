import { NextResponse } from "next/server";
import { z } from "zod";
import { getDbPool } from "@/lib/db";
import { createEvidenceDownload, deleteEvidenceObject } from "@/lib/evidence-vault";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function getPiUid(request: Request) {
  const token = (request.headers.get("authorization") ?? "").replace(/^Bearer /i, "").trim();
  if (!token) return null;
  const response = await fetch("https://api.minepi.com/v2/me", {
    headers: { Authorization: "Bearer " + token }, cache: "no-store",
  });
  if (!response.ok) return null;
  const identity = z.object({ uid: z.string().min(1) }).safeParse(await response.json());
  return identity.success ? identity.data.uid : null;
}

async function ownedEvidence(id: string, uid: string) {
  return getDbPool().query(
    `SELECT e.id, e.storage_key, e.metadata, e.status AS evidence_status,
            p.status AS proof_status
     FROM evidence e
     JOIN users u ON u.id = e.contributor_id
     JOIN proof_requests p ON p.id = e.proof_request_id
     WHERE e.id = $1 AND u.pi_uid = $2
     LIMIT 1`,
    [id, uid],
  );
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ success: false, error: "Invalid evidence ID." }, { status: 400 });
  let uid: string | null;
  try { uid = await getPiUid(request); }
  catch { return NextResponse.json({ success: false, error: "Pi identity service is unavailable." }, { status: 502 }); }
  if (!uid) return NextResponse.json({ success: false, error: "Pi session could not be verified." }, { status: 401 });
  try {
    const result = await ownedEvidence(id, uid);
    const row = result.rows[0];
    if (!row || row.metadata?.deletedAt || row.metadata?.permanentlyDeletedAt || row.evidence_status !== "AVAILABLE") {
      return NextResponse.json({ success: false, error: "This evidence file is not available." }, { status: 404 });
    }
    const download = await createEvidenceDownload(row.storage_key);
    return NextResponse.json({ success: true, ...download });
  } catch {
    return NextResponse.json({ success: false, error: "A secure download link could not be created." }, { status: 503 });
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ success: false, error: "Invalid evidence ID." }, { status: 400 });
  let uid: string | null;
  try { uid = await getPiUid(request); }
  catch { return NextResponse.json({ success: false, error: "Pi identity service is unavailable." }, { status: 502 }); }
  if (!uid) return NextResponse.json({ success: false, error: "Pi session could not be verified." }, { status: 401 });
  const parsed = z.object({ action: z.literal("restore") }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, error: "Unsupported evidence action." }, { status: 400 });
  try {
    const result = await ownedEvidence(id, uid);
    const row = result.rows[0];
    if (!row || !row.metadata?.deletedAt || row.metadata?.permanentlyDeletedAt) {
      return NextResponse.json({ success: false, error: "This file is not in the Recycle Bin." }, { status: 404 });
    }
    if (row.proof_status === "UNDER_REVIEW") return NextResponse.json({ success: false, error: "Evidence attached to a claim under review cannot be changed." }, { status: 409 });
    await getDbPool().query(
      "UPDATE evidence SET metadata = metadata - 'deletedAt' - 'deletedBy' WHERE id = $1",
      [id],
    );
    return NextResponse.json({ success: true, restored: true });
  } catch {
    return NextResponse.json({ success: false, error: "Evidence could not be restored." }, { status: 503 });
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ success: false, error: "Invalid evidence ID." }, { status: 400 });
  let uid: string | null;
  try { uid = await getPiUid(request); }
  catch { return NextResponse.json({ success: false, error: "Pi identity service is unavailable." }, { status: 502 }); }
  if (!uid) return NextResponse.json({ success: false, error: "Pi session could not be verified." }, { status: 401 });
  const parsed = z.object({ permanent: z.boolean().optional().default(false) }).safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ success: false, error: "Invalid delete request." }, { status: 400 });
  try {
    const result = await ownedEvidence(id, uid);
    const row = result.rows[0];
    if (!row || row.metadata?.permanentlyDeletedAt) return NextResponse.json({ success: false, error: "Evidence file not found." }, { status: 404 });
    if (row.proof_status === "UNDER_REVIEW") return NextResponse.json({ success: false, error: "Evidence attached to a claim under review cannot be removed." }, { status: 409 });

    if (parsed.data.permanent) {
      if (!row.metadata?.deletedAt) return NextResponse.json({ success: false, error: "Move this file to the Recycle Bin before permanently deleting it." }, { status: 409 });
      await deleteEvidenceObject(row.storage_key);
      await getDbPool().query(
        "UPDATE evidence SET metadata = metadata || jsonb_build_object('permanentlyDeletedAt', now()) WHERE id = $1",
        [id],
      );
      return NextResponse.json({ success: true, permanentlyDeleted: true });
    }

    if (row.metadata?.deletedAt) return NextResponse.json({ success: true, alreadyTrashed: true });
    await getDbPool().query(
      "UPDATE evidence SET metadata = metadata || jsonb_build_object('deletedAt', now(), 'deletedBy', $2) WHERE id = $1",
      [id, uid],
    );
    return NextResponse.json({ success: true, trashed: true });
  } catch {
    return NextResponse.json({ success: false, error: "Evidence could not be removed. Please try again." }, { status: 503 });
  }
}
