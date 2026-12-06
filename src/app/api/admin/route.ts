import { NextResponse } from "next/server";
import { z } from "zod";
import { getDbPool } from "@/lib/db";
import { getAdminRole, getBearerToken, verifyPiAccessToken } from "@/lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function authorize(request: Request) {
  const identity = await verifyPiAccessToken(getBearerToken(request));
  if (!identity) return { response: NextResponse.json({ success: false, error: "A valid Pi sign-in is required." }, { status: 401 }) };
  const role = await getAdminRole(identity);
  if (!role) return { response: NextResponse.json({ success: false, error: "This Pi account is not authorised for the Admin Panel.", piUid: identity.uid }, { status: 403 }) };
  return { identity, role };
}

export async function GET(request: Request) {
  const pageParam = Number(new URL(request.url).searchParams.get("page") ?? "1");
  const page = Number.isInteger(pageParam) && pageParam > 0 ? pageParam : 1;
  const pageSize = 100;
  const offset = (page - 1) * pageSize;
  const access = await authorize(request);
  if ("response" in access) return access.response;
  try {
    const pool = getDbPool();
    const [proofs, reviewers, admins, counts, audit, proofCount] = await Promise.all([
      pool.query(
        `SELECT pr.id, pr.title, pr.description, pr.category, pr.scope, pr.status, pr.created_at,
                u.display_name AS creator, pr.reviewer_quorum,
                (SELECT COUNT(*)::int FROM verification_assignments va WHERE va.proof_request_id = pr.id AND va.status = 'ASSIGNED') AS assigned_reviewers,
                (SELECT COUNT(*)::int FROM verification_submissions vs JOIN verification_assignments va ON va.id = vs.assignment_id WHERE va.proof_request_id = pr.id) AS completed_reviews
         FROM proof_requests pr JOIN users u ON u.id = pr.creator_id
         ORDER BY pr.created_at DESC LIMIT $1 OFFSET $2`, [pageSize, offset]
      ),
      pool.query(
        `SELECT u.id, u.pi_uid, u.display_name, u.reputation_score, rp.enabled, rp.opted_in_at,
                COUNT(DISTINCT va.id) FILTER (WHERE va.status = 'ASSIGNED')::int AS open_assignments,
                COUNT(DISTINCT vs.id)::int AS completed_reviews
         FROM reviewer_profiles rp JOIN users u ON u.id = rp.user_id
         LEFT JOIN verification_assignments va ON va.reviewer_id = u.id
         LEFT JOIN verification_submissions vs ON vs.assignment_id = va.id
         GROUP BY u.id, rp.enabled, rp.opted_in_at ORDER BY rp.opted_in_at DESC LIMIT 100`
      ),
      pool.query("SELECT pi_uid, display_name, role, created_at FROM admin_users ORDER BY created_at DESC"),
      pool.query(
        `SELECT
          (SELECT COUNT(*)::int FROM proof_requests) AS total,
          (SELECT COUNT(*)::int FROM proof_requests WHERE status = 'PENDING') AS pending,
          (SELECT COUNT(*)::int FROM proof_requests WHERE status = 'UNDER_REVIEW') AS reviewing,
          (SELECT COUNT(*)::int FROM reviewer_profiles WHERE enabled = TRUE) AS reviewers`
      ),
      pool.query("SELECT actor_name, action, target_type, target_id, details, created_at FROM admin_audit_logs ORDER BY created_at DESC LIMIT 30"),
      pool.query("SELECT COUNT(*)::int AS total FROM proof_requests"),
    ]);
    return NextResponse.json({
      success: true,
      identity: { username: access.identity.username, role: access.role },
      stats: counts.rows[0],
      proofs: proofs.rows,
      pagination: { page, pageSize, total: proofCount.rows[0].total, totalPages: Math.max(1, Math.ceil(proofCount.rows[0].total / pageSize)) },
      reviewers: reviewers.rows,
      admins: access.role === "OWNER" ? admins.rows : [],
      audit: audit.rows,
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ success: false, error: "Admin data is unavailable. Confirm the database migration has been applied." }, { status: 503 });
  }
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("assign_reviewer"), proofId: z.string().uuid(), reviewerId: z.string().uuid() }),
  z.object({ action: z.literal("set_reviewer"), reviewerId: z.string().uuid(), enabled: z.boolean() }),
  z.object({ action: z.literal("add_admin"), piUid: z.string().trim().min(3).max(200), displayName: z.string().trim().min(1).max(80), role: z.enum(["ADMIN", "MODERATOR"]) }),
  z.object({ action: z.literal("remove_admin"), piUid: z.string().trim().min(3).max(200) }),
]);

export async function POST(request: Request) {
  const access = await authorize(request);
  if ("response" in access) return access.response;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ success: false, error: "Invalid JSON body." }, { status: 400 }); }
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ success: false, error: "Invalid admin action." }, { status: 400 });

  const action = parsed.data;
  if ((action.action === "add_admin" || action.action === "remove_admin") && access.role !== "OWNER") {
    return NextResponse.json({ success: false, error: "Only the project owner can manage administrator access." }, { status: 403 });
  }

  const pool = getDbPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (action.action === "assign_reviewer") {
      const proof = await client.query<{ creator_id: string; status: string }>("SELECT creator_id, status FROM proof_requests WHERE id = $1 FOR UPDATE", [action.proofId]);
      const reviewer = await client.query<{ id: string; enabled: boolean }>("SELECT u.id, rp.enabled FROM users u JOIN reviewer_profiles rp ON rp.user_id = u.id WHERE u.id = $1 FOR UPDATE", [action.reviewerId]);
      if (!proof.rowCount || !reviewer.rowCount) throw new Error("Claim or reviewer was not found.");
      if (proof.rows[0].creator_id === action.reviewerId) throw new Error("A claim creator cannot review their own claim.");
      if (proof.rows[0].status !== "PENDING" && proof.rows[0].status !== "UNDER_REVIEW") throw new Error("Only pending or active claims can receive reviewers.");
      if (!reviewer.rows[0].enabled) throw new Error("This reviewer is currently inactive.");
      await client.query("INSERT INTO verification_assignments (proof_request_id, reviewer_id, status, due_at) VALUES ($1, $2, 'ASSIGNED', now() + interval '48 hours') ON CONFLICT (proof_request_id, reviewer_id) DO NOTHING", [action.proofId, action.reviewerId]);
      const assigned = await client.query("SELECT COUNT(*)::int AS total FROM verification_assignments WHERE proof_request_id = $1 AND status = 'ASSIGNED'", [action.proofId]);
      await client.query("UPDATE proof_requests SET status = 'UNDER_REVIEW', updated_at = now() WHERE id = $1 AND status = 'PENDING'", [action.proofId]);
      await client.query("INSERT INTO admin_audit_logs (actor_pi_uid, actor_name, action, target_type, target_id, details) VALUES ($1,$2,$3,$4,$5,$6::jsonb)", [access.identity.uid, access.identity.username, action.action, "proof", action.proofId, JSON.stringify({ reviewerId: action.reviewerId, assignedOpen: assigned.rows[0].total })]);
    } else if (action.action === "set_reviewer") {
      await client.query("UPDATE reviewer_profiles SET enabled = $2, updated_at = now() WHERE user_id = $1", [action.reviewerId, action.enabled]);
      await client.query("INSERT INTO admin_audit_logs (actor_pi_uid, actor_name, action, target_type, target_id, details) VALUES ($1,$2,$3,$4,$5,$6::jsonb)", [access.identity.uid, access.identity.username, action.action, "reviewer", action.reviewerId, JSON.stringify({ enabled: action.enabled })]);
    } else if (action.action === "add_admin") {
      await client.query("INSERT INTO admin_users (pi_uid, display_name, role, created_by_pi_uid) VALUES ($1,$2,$3,$4) ON CONFLICT (pi_uid) DO UPDATE SET display_name = EXCLUDED.display_name, role = EXCLUDED.role", [action.piUid, action.displayName, action.role, access.identity.uid]);
      await client.query("INSERT INTO admin_audit_logs (actor_pi_uid, actor_name, action, target_type, target_id, details) VALUES ($1,$2,$3,$4,$5,$6::jsonb)", [access.identity.uid, access.identity.username, action.action, "admin", action.piUid, JSON.stringify({ role: action.role, displayName: action.displayName })]);
    } else {
      await client.query("DELETE FROM admin_users WHERE pi_uid = $1", [action.piUid]);
      await client.query("INSERT INTO admin_audit_logs (actor_pi_uid, actor_name, action, target_type, target_id) VALUES ($1,$2,$3,$4,$5)", [access.identity.uid, access.identity.username, action.action, "admin", action.piUid]);
    }
    await client.query("COMMIT");
    return NextResponse.json({ success: true });
  } catch (cause) {
    await client.query("ROLLBACK").catch(() => undefined);
    return NextResponse.json({ success: false, error: cause instanceof Error ? cause.message : "Admin action failed." }, { status: 400 });
  } finally { client.release(); }
}
