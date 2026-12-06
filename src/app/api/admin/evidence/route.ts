import { NextResponse } from "next/server";
import { z } from "zod";
import { getDbPool } from "@/lib/db";
import { getAdminRole, getBearerToken, verifyPiAccessToken } from "@/lib/admin-auth";
import { createEvidenceDownload, deleteEvidenceObject } from "@/lib/evidence-vault";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function authorize(request: Request) {
  const identity = await verifyPiAccessToken(getBearerToken(request));
  if (!identity) return { response: NextResponse.json({ success: false, error: "A valid Pi sign-in is required." }, { status: 401 }) };
  const role = await getAdminRole(identity);
  if (!role) return { response: NextResponse.json({ success: false, error: "Admin access required." }, { status: 403 }) };
  return { identity, role };
}
export async function GET(request: Request) {
  const access = await authorize(request);
  if ("response" in access) return access.response;
  const tab = new URL(request.url).searchParams.get("tab") ?? "all";
  if (!["all", "verified", "trash"].includes(tab)) return NextResponse.json({ success: false, error: "Invalid evidence filter." }, { status: 400 });
  try {
    const result = await getDbPool().query(
      \`SELECT e.id, e.storage_key, e.content_sha256, e.media_type, e.byte_size, e.received_at, e.status AS evidence_status, e.metadata,
        p.id AS proof_id, p.title AS proof_title, p.category, p.status AS proof_status,
        u.display_name AS submitter, u.pi_uid AS submitter_pi_uid
       FROM evidence e JOIN proof_requests p ON p.id = e.proof_request_id
       JOIN users u ON u.id = e.contributor_id
       WHERE e.metadata->>'permanentlyDeletedAt' IS NULL
         AND ($1 = 'all' AND e.metadata->>'deletedAt' IS NULL
           OR $1 = 'verified' AND e.metadata->>'deletedAt' IS NULL AND p.status = 'VERIFIED' AND e.status = 'AVAILABLE'
           OR $1 = 'trash' AND e.metadata->>'deletedAt' IS NOT NULL)
       ORDER BY e.received_at DESC LIMIT 500\`,
      [tab],
    );
    const evidence = await Promise.all(result.rows.map(async item => {
      let downloadUrl: string | null = null;
      if (item.evidence_status === "AVAILABLE" && !item.metadata?.deletedAt) {
        try { downloadUrl = (await createEvidenceDownload(item.storage_key)).url; } catch { downloadUrl = null; }
      }
      return { ...item, storage_key: undefined, byte_size: Number(item.byte_size), file_name: item.metadata?.originalFileName ?? "Evidence file", deleted_at: item.metadata?.deletedAt ?? null, downloadUrl };
    }));
    return NextResponse.json({ success: true, evidence }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch { return NextResponse.json({ success: false, error: "Admin evidence could not be loaded." }, { status: 503 }); }
}
export async function PATCH(request: Request) {
  const access = await authorize(request);
  if ("response" in access) return access.response;
  const parsed = z.object({ action: z.literal("restore"), evidenceId: z.string().uuid() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, error: "Invalid restore request." }, { status: 400 });
  try {
    const pool = getDbPool();
    const result = await pool.query(
      "SELECT e.metadata, p.status AS proof_status FROM evidence e JOIN proof_requests p ON p.id = e.proof_request_id WHERE e.id = $1",
      [parsed.data.evidenceId],
    );
    const item = result.rows[0];
    if (!item || !item.metadata?.deletedAt || item.metadata?.permanentlyDeletedAt) return NextResponse.json({ success: false, error: "Evidence is not in the Recycle Bin." }, { status: 404 });
    await pool.query("UPDATE evidence SET metadata = metadata - 'deletedAt' - 'deletedBy' WHERE id = $1", [parsed.data.evidenceId]);
    await pool.query("INSERT INTO admin_audit_logs (actor_pi_uid, actor_name, action, target_type, target_id) VALUES ($1,$2,'evidence_restored','evidence',$3)", [access.identity.uid, access.identity.username, parsed.data.evidenceId]);
    return NextResponse.json({ success: true });
  } catch { return NextResponse.json({ success: false, error: "Evidence could not be restored." }, { status: 503 }); }
}
export async function DELETE(request: Request) {
  const access = await authorize(request);
  if ("response" in access) return access.response;
  const parsed = z.object({ evidenceId: z.string().uuid(), permanent: z.boolean().optional().default(false) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, error: "Invalid evidence delete request." }, { status: 400 });
  const pool = getDbPool();
  try {
    const result = await pool.query(
      "SELECT e.storage_key, e.metadata, p.status AS proof_status FROM evidence e JOIN proof_requests p ON p.id = e.proof_request_id WHERE e.id = $1",
      [parsed.data.evidenceId],
    );
    const item = result.rows[0];
    if (!item || item.metadata?.permanentlyDeletedAt) return NextResponse.json({ success: false, error: "Evidence file not found." }, { status: 404 });
    if (item.proof_status === "UNDER_REVIEW") return NextResponse.json({ success: false, error: "Evidence attached to an application under review is locked." }, { status: 409 });
    if (parsed.data.permanent) {
      if (!item.metadata?.deletedAt) return NextResponse.json({ success: false, error: "Move the file to the Recycle Bin before permanent deletion." }, { status: 409 });
      await deleteEvidenceObject(item.storage_key);
      await pool.query("UPDATE evidence SET metadata = metadata || jsonb_build_object('permanentlyDeletedAt', now()) WHERE id = $1", [parsed.data.evidenceId]);
      await pool.query("INSERT INTO admin_audit_logs (actor_pi_uid, actor_name, action, target_type, target_id) VALUES ($1,$2,'evidence_permanently_deleted','evidence',$3)", [access.identity.uid, access.identity.username, parsed.data.evidenceId]);
      return NextResponse.json({ success: true, permanentlyDeleted: true });
    }
    if (item.metadata?.deletedAt) return NextResponse.json({ success: true, alreadyTrashed: true });
    await pool.query("UPDATE evidence SET metadata = metadata || jsonb_build_object('deletedAt', now(), 'deletedBy', $2) WHERE id = $1", [parsed.data.evidenceId, access.identity.uid]);
    await pool.query("INSERT INTO admin_audit_logs (actor_pi_uid, actor_name, action, target_type, target_id) VALUES ($1,$2,'evidence_trashed','evidence',$3)", [access.identity.uid, access.identity.username, parsed.data.evidenceId]);
    return NextResponse.json({ success: true, trashed: true });
  } catch { return NextResponse.json({ success: false, error: "Evidence could not be removed." }, { status: 503 }); }
}
