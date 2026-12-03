import { z } from "zod";
import { getDbPool } from "@/lib/db";

export type PiIdentity = { uid: string; username: string };
export type AdminRole = "OWNER" | "ADMIN" | "MODERATOR";

export async function verifyPiAccessToken(accessToken: string): Promise<PiIdentity | null> {
  if (!accessToken || accessToken.length > 4096) return null;
  try {
    const response = await fetch("https://api.minepi.com/v2/me", {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (!response.ok) return null;
    const parsed = z.object({ uid: z.string().min(1), username: z.string().min(1) }).safeParse(await response.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function getAdminRole(identity: PiIdentity): Promise<AdminRole | null> {
  const ownerUid = process.env.PROOFGRID_OWNER_PI_UID?.trim();
  if (ownerUid && identity.uid === ownerUid) return "OWNER";
  try {
    const pool = getDbPool();
    const result = await pool.query<{ role: AdminRole }>(
      "SELECT role FROM admin_users WHERE pi_uid = $1 LIMIT 1",
      [identity.uid],
    );
    return result.rows[0]?.role ?? null;
  } catch {
    // A missing migration must fail closed, while still allowing the owner to retrieve their own Pi UID.
    return null;
  }
}

export function getBearerToken(request: Request): string {
  const authorization = request.headers.get("authorization") ?? "";
  return authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
}
