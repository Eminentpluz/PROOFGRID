"use client";

import { useState } from "react";
import Link from "next/link";
import { initializePiSDK } from "@/lib/pi-client";
import { formatProofCategory } from "@/lib/proof-categories";

type AdminData = {
  success: boolean; error?: string; piUid?: string;
  identity?: { username: string; role: string };
  stats?: { total: number; pending: number; reviewing: number; reviewers: number };
  proofs?: { id: string; title: string; category: string; status: string; creator: string; created_at: string; reviewer_quorum: number; assigned_reviewers: number; completed_reviews: number }[];
  reviewers?: { id: string; pi_uid: string; display_name: string; reputation_score: string; enabled: boolean; open_assignments: number; completed_reviews: number }[];
  admins?: { pi_uid: string; display_name: string; role: string; created_at: string }[];
  audit?: { actor_name: string; action: string; target_type: string; target_id: string; created_at: string }[];
};

export default function AdminPage() {
  const [token, setToken] = useState("");
  const [data, setData] = useState<AdminData | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [piUid, setPiUid] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState<"ADMIN" | "MODERATOR">("MODERATOR");
  const [notice, setNotice] = useState("");

  async function signIn() {
    setBusy(true); setError(""); setNotice("");
    try {
      const pi = await initializePiSDK();
      const auth = await pi.authenticate(["username"], () => undefined);
      setToken(auth.accessToken);
      const response = await fetch("/api/admin", { headers: { Authorization: `Bearer ${auth.accessToken}` }, cache: "no-store" });
      const result = await response.json() as AdminData;
      if (!response.ok || !result.success) {
        if (result.piUid) setPiUid(result.piUid);
        throw new Error(result.error ?? "Admin access could not be verified.");
      }
      setData(result);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Pi sign-in failed."); }
    finally { setBusy(false); }
  }

  async function act(payload: Record<string, unknown>) {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(payload) });
      const result = await response.json() as { success: boolean; error?: string };
      if (!response.ok || !result.success) throw new Error(result.error ?? "Action failed.");
      setNotice("Admin action recorded.");
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Action failed."); }
    finally { setBusy(false); }
  }

  async function refresh() {
    const response = await fetch("/api/admin", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    const result = await response.json() as AdminData;
    if (response.ok && result.success) setData(result);
    else throw new Error(result.error ?? "Could not refresh admin data.");
  }

  return (
    <main className="admin-shell">
      <header className="admin-topbar"><Link className="brand" href="/"><img className="brand-mark" src="/proofgrid-mark.svg" alt="" /><span>PROOFGRID</span></Link><span className="network-pill"><i className="dot" /> PI TESTNET · ADMIN</span></header>
      <section className="admin-hero"><div className="eyebrow">SECURE OPERATIONS</div><h1>Administration.</h1><p className="hero-copy">Manage claim operations, reviewer eligibility and platform access. Independent consensus remains the only path to a verified outcome.</p>
        {!data && <div className="panel admin-login"><div><div className="panel-kicker">RESTRICTED WORKSPACE</div><strong>Owner and authorised staff only</strong><p className="empty-copy">Sign in with the Pi account registered for administrator access.</p></div><button className="login-button" onClick={signIn} disabled={busy}>{busy ? "VERIFYING…" : "SIGN IN WITH PI"}</button></div>}
        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p className="review-success" role="status">{notice}</p>}
        {piUid && !data && <div className="panel admin-login"><div><div className="panel-kicker">YOUR PI IDENTITY</div><strong>Pi UID: {piUid}</strong><p className="empty-copy">For the initial owner setup, add this value as PROOFGRID_OWNER_PI_UID in Vercel Environment Variables, then redeploy. This UID is not a password.</p></div><button className="login-button" onClick={() => navigator.clipboard.writeText(piUid)}>COPY UID</button></div>}
        {data && <>
          <div className="admin-toolbar"><div><span className="panel-kicker">SIGNED IN AS</span><strong>{data.identity?.username} · {data.identity?.role}</strong></div><button className="login-button" onClick={() => refresh()} disabled={busy}>REFRESH DATA</button></div>
          <div className="admin-metrics">
            <article className="panel"><span className="panel-kicker">TOTAL CLAIMS</span><strong>{data.stats?.total ?? 0}</strong></article>
            <article className="panel"><span className="panel-kicker">PENDING</span><strong>{data.stats?.pending ?? 0}</strong></article>
            <article className="panel"><span className="panel-kicker">UNDER REVIEW</span><strong>{data.stats?.reviewing ?? 0}</strong></article>
            <article className="panel"><span className="panel-kicker">ACTIVE REVIEWERS</span><strong>{data.stats?.reviewers ?? 0}</strong></article>
          </div>
          <section className="panel admin-section"><div className="panel-head"><span className="panel-title">Submission queue</span><span className="panel-kicker">LATEST 100</span></div>
            <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>CLAIM</th><th>SUBMITTER</th><th>STATUS</th><th>REVIEW PROGRESS</th><th>ASSIGN</th></tr></thead><tbody>{(data.proofs ?? []).map(proof => <tr key={proof.id}><td><strong>{proof.title}</strong><small>{formatProofCategory(proof.category)} · {proof.id.slice(0,8)}</small></td><td>{proof.creator}</td><td><span className={`admin-status status-${proof.status.toLowerCase()}`}>{proof.status}</span></td><td>{proof.completed_reviews}/{proof.reviewer_quorum} completed · {proof.assigned_reviewers} open</td><td><select aria-label={`Assign reviewer to ${proof.title}`} defaultValue="" onChange={event => { if (event.target.value) void act({ action: "assign_reviewer", proofId: proof.id, reviewerId: event.target.value }); }}><option value="">Choose reviewer</option>{(data.reviewers ?? []).filter(r => r.enabled && r.pi_uid !== "").map(r => <option key={r.id} value={r.id}>{r.display_name} · {r.open_assignments} open</option>)}</select></td></tr>)}</tbody></table></div>
          </section>
          <section className="panel admin-section"><div className="panel-head"><span className="panel-title">Reviewer management</span><span className="panel-kicker">{data.reviewers?.length ?? 0} REGISTERED</span></div>
            <div className="admin-reviewers">{(data.reviewers ?? []).map(reviewer => <div className="admin-reviewer" key={reviewer.id}><div><strong>{reviewer.display_name}</strong><small>{reviewer.pi_uid.slice(0,10)}… · {reviewer.completed_reviews} reviews · reputation {reviewer.reputation_score}</small></div><button className="login-button" disabled={busy} onClick={() => void act({ action: "set_reviewer", reviewerId: reviewer.id, enabled: !reviewer.enabled })}>{reviewer.enabled ? "DISABLE" : "ENABLE"}</button></div>)}</div>
          </section>
          {data.identity?.role === "OWNER" && <section className="panel admin-section"><div className="panel-head"><span className="panel-title">Administrator access</span><span className="panel-kicker">OWNER CONTROL</span></div>
            <form className="admin-add-form" onSubmit={event => { event.preventDefault(); void act({ action: "add_admin", piUid, displayName, role }); setPiUid(""); setDisplayName(""); }}>
              <label>Pi UID<input value={piUid} onChange={event => setPiUid(event.target.value)} required placeholder="Verified Pi UID" /></label>
              <label>Display name<input value={displayName} onChange={event => setDisplayName(event.target.value)} required placeholder="Pi username" /></label>
              <label>Access role<select value={role} onChange={event => setRole(event.target.value as typeof role)}><option value="MODERATOR">Moderator</option><option value="ADMIN">Admin</option></select></label>
              <button className="login-button" disabled={busy}>ADD ADMIN</button>
            </form>
            {(data.admins ?? []).map(admin => <div className="admin-reviewer" key={admin.pi_uid}><div><strong>{admin.display_name} · {admin.role}</strong><small>{admin.pi_uid}</small></div><button className="login-button" disabled={busy} onClick={() => void act({ action: "remove_admin", piUid: admin.pi_uid })}>REMOVE</button></div>)}
          </section>}
          <section className="panel admin-section"><div className="panel-head"><span className="panel-title">Administrative audit log</span><span className="panel-kicker">LATEST 30</span></div>{(data.audit ?? []).map((item, index) => <div className="admin-audit-row" key={item.created_at + index}><strong>{item.action.replaceAll("_"," ")}</strong><span>{item.actor_name} · {item.target_type} {item.target_id?.slice(0,8)}</span><time>{new Date(item.created_at).toLocaleString()}</time></div>)}</section>
        </>}
      </section>
      <footer className="footer"><span>PROOFGRID · EVIDENCE FIRST</span><span>PI STAGING / TESTNET</span></footer>
    </main>
  );
}
