"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { initializePiSDK } from "@/lib/pi-client";
import { formatProofCategory } from "@/lib/proof-categories";
import AdminEvidenceVault from "@/components/AdminEvidenceVault";

type AdminData = {
  success: boolean; error?: string; piUid?: string;
  identity?: { username: string; role: string };
  stats?: { total: number; pending: number; reviewing: number; reviewers: number };
  proofs?: { id: string; title: string; category: string; status: string; creator: string; created_at: string; reviewer_quorum: number; assigned_reviewers: number; completed_reviews: number }[];
  reviewers?: { id: string; pi_uid: string; display_name: string; reputation_score: string; enabled: boolean; open_assignments: number; completed_reviews: number }[];
  admins?: { pi_uid: string; display_name: string; role: string; created_at: string }[];
  audit?: { actor_name: string; action: string; target_type: string; target_id: string; created_at: string }[];
  pagination?: { page: number; pageSize: number; total: number; totalPages: number };
};
type AdminMessage = { id:string; sender_name:string; sender_role:string; message:string; created_at:string };
type ProofApplication = {
  success: boolean; error?: string;
  proof: { id: string; title: string; description: string; category: string; scope: Record<string, unknown>; evidence_notes: string; status: string; created_at: string; creator: string; creator_pi_uid: string };
  evidence: { id: string; content_sha256: string; media_type: string; byte_size: number; received_at: string; status: string; downloadUrl: string | null }[];
  reviews: { assignment_id: string; assignment_status: string; assigned_at: string; reviewer: string; reviewer_pi_uid: string; decision: string | null; rationale: string | null; submitted_at: string | null }[];
  passport: { passport_code: string; status: string; outcome_summary: string } | null;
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
  const [page, setPage] = useState(1);
  const [application, setApplication] = useState<ProofApplication | null>(null);
  const [openingProof, setOpeningProof] = useState(false);
  const [messages, setMessages] = useState<AdminMessage[]>([]);
  const [messageDraft, setMessageDraft] = useState("");
  const [sendingMessage, setSendingMessage] = useState(false);
  const applicationPanelRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (application) applicationPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [application]);

  async function signIn() {
    setBusy(true); setError(""); setNotice("");
    try {
      const pi = await initializePiSDK();
      const auth = await pi.authenticate(["username"], () => undefined);
      setToken(auth.accessToken);
      const response = await fetch("/api/admin?page=1", { headers: { Authorization: `Bearer ${auth.accessToken}` }, cache: "no-store" });
      const result = await response.json() as AdminData;
      if (!response.ok || !result.success) {
        if (result.piUid) setPiUid(result.piUid);
        throw new Error(result.error ?? "Admin access could not be verified.");
      }
      setData(result); setPage(1); setApplication(null);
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

  async function refresh(nextPage = page) {
    const response = await fetch(`/api/admin?page=${nextPage}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    const result = await response.json() as AdminData;
    if (response.ok && result.success) { setData(result); setPage(nextPage); }
    else throw new Error(result.error ?? "Could not refresh admin data.");
  }

  async function openApplication(proofId: string) {
    setOpeningProof(true); setError(""); setApplication(null);
    try {
      const response = await fetch(`/api/admin/proofs/${proofId}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
      const result = await response.json() as ProofApplication;
      if (!response.ok || !result.success) throw new Error(result.error ?? "Could not open this application.");
      setApplication(result);
      const messageResponse = await fetch(`/api/admin/proofs/${proofId}/messages`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
      const messageData = await messageResponse.json() as { success:boolean; messages?:AdminMessage[]; error?:string };
      if (!messageResponse.ok || !messageData.success) throw new Error(messageData.error ?? "Message history could not be loaded.");
      setMessages(messageData.messages ?? []); setMessageDraft("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not open this application."); }
    finally { setOpeningProof(false); }
  }

  async function sendMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!application || messageDraft.trim().length < 2 || sendingMessage) return;
    setSendingMessage(true); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/admin/proofs/${application.proof.id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ message: messageDraft }),
      });
      const result = await response.json() as { success: boolean; message?: AdminMessage; error?: string };
      if (!response.ok || !result.success || !result.message) throw new Error(result.error ?? "Message could not be sent.");
      setMessages(current => [...current, result.message as AdminMessage]);
      setMessageDraft("");
      setNotice("Response sent to the submitter. They can read it in their Messages page.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Message could not be sent.");
    } finally { setSendingMessage(false); }
  }

  return (
    <main className="admin-shell">
      <header className="admin-topbar"><Link className="brand" href="/"><img className="brand-mark" src="/proofgrid-mark.svg" alt="" /><span>PROOFGRID</span></Link><span className="network-pill"><i className="dot" /> PI TESTNET · ADMIN</span></header>
      <section className="admin-hero"><div className="eyebrow">SECURE OPERATIONS</div><h1>Administration.</h1><p className="hero-copy">Manage claim operations, reviewer eligibility and platform access. Independent consensus remains the only path to a verified outcome.</p>
        {!data && <div className="panel admin-login"><div><div className="panel-kicker">RESTRICTED WORKSPACE</div><strong>Owner and authorised staff only</strong><p className="empty-copy">Sign in with the Pi account registered for administrator access.</p></div><button className="login-button" onClick={signIn} disabled={busy}>{busy ? "VERIFYING…" : "SIGN IN WITH PI"}</button></div>}
        {(!application || !data) && error && <p className="error" role="alert">{error}</p>}
        {(!application || !data) && notice && <p className="review-success" role="status">{notice}</p>}
        {application && error && <p className="error" role="alert">{error}</p>}
        {application && notice && <p className="review-success" role="status">{notice}</p>}
        {piUid && !data && <div className="panel admin-login"><div><div className="panel-kicker">YOUR PI IDENTITY</div><strong>Pi UID: {piUid}</strong><p className="empty-copy">For the initial owner setup, add this value as PROOFGRID_OWNER_PI_UID in Vercel Environment Variables, then redeploy. This UID is not a password.</p></div><button className="login-button" onClick={() => navigator.clipboard.writeText(piUid)}>COPY UID</button></div>}
        {data && <>
          {!application && <>
          <div className="admin-toolbar"><div><span className="panel-kicker">SIGNED IN AS</span><strong>{data.identity?.username} · {data.identity?.role}</strong></div><button className="login-button" onClick={() => refresh()} disabled={busy}>REFRESH DATA</button></div>
          <div className="admin-metrics">
            <article className="panel"><span className="panel-kicker">TOTAL CLAIMS</span><strong>{data.stats?.total ?? 0}</strong></article>
            <article className="panel"><span className="panel-kicker">PENDING</span><strong>{data.stats?.pending ?? 0}</strong></article>
            <article className="panel"><span className="panel-kicker">UNDER REVIEW</span><strong>{data.stats?.reviewing ?? 0}</strong></article>
            <article className="panel"><span className="panel-kicker">ACTIVE REVIEWERS</span><strong>{data.stats?.reviewers ?? 0}</strong></article>
          </div>
          <section className="panel admin-section"><div className="panel-head"><span className="panel-title">Submission queue</span><span className="panel-kicker">{data.pagination?.total ?? data.stats?.total ?? 0} TOTAL · PAGE {data.pagination?.page ?? page} / {data.pagination?.totalPages ?? 1}</span></div>
            <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>CLAIM</th><th>SUBMITTER</th><th>STATUS</th><th>REVIEW PROGRESS</th><th>ASSIGN</th><th>APPLICATION</th></tr></thead><tbody>{(data.proofs ?? []).map(proof => <tr key={proof.id}><td data-label="CLAIM"><strong>{proof.title}</strong><small>{formatProofCategory(proof.category)} · {proof.id.slice(0,8)}</small></td><td data-label="SUBMITTER">{proof.creator}</td><td data-label="STATUS"><span className={`admin-status status-${proof.status.toLowerCase()}`}>{proof.status}</span></td><td data-label="REVIEW PROGRESS">{proof.completed_reviews}/{proof.reviewer_quorum} completed · {proof.assigned_reviewers} open</td><td data-label="ASSIGN"><select aria-label={`Assign reviewer to ${proof.title}`} defaultValue="" onChange={event => { if (event.target.value) void act({ action: "assign_reviewer", proofId: proof.id, reviewerId: event.target.value }); }}><option value="">Choose reviewer</option>{(data.reviewers ?? []).filter(r => r.enabled && r.pi_uid !== "").map(r => <option key={r.id} value={r.id}>{r.display_name} · {r.open_assignments} open</option>)}</select></td><td data-label="APPLICATION"><button className="login-button" disabled={openingProof} onClick={() => void openApplication(proof.id)}>{openingProof ? "OPENING…" : "OPEN APPLICATION"}</button></td></tr>)}</tbody></table></div>
            <div className="admin-reviewer"><small>Showing {(data.proofs ?? []).length} of {data.pagination?.total ?? data.stats?.total ?? 0} submitted applications</small><div><button className="login-button" disabled={busy || page <= 1} onClick={() => void refresh(page - 1)}>PREVIOUS</button> <button className="login-button" disabled={busy || page >= (data.pagination?.totalPages ?? 1)} onClick={() => void refresh(page + 1)}>NEXT</button></div></div>
          </section>
          <AdminEvidenceVault token={token} />
          </>}
          {application && <section ref={applicationPanelRef} className="panel admin-section"><div className="panel-head"><span className="panel-title">Full proof application</span><button className="login-button" onClick={() => { setApplication(null); setMessages([]); setMessageDraft(""); setError(""); setNotice(""); }}>← BACK TO APPLICATIONS</button></div>
            <div className="panel-kicker">{application.proof.id} · {application.proof.status}</div><h2>{application.proof.title}</h2><p>{application.proof.description}</p>
            <div className="admin-reviewer"><span><strong>Submitted by</strong><small>{application.proof.creator} · Pi UID {application.proof.creator_pi_uid}</small></span><span><strong>Category</strong><small>{formatProofCategory(application.proof.category)}</small></span><span><strong>Submitted</strong><small>{new Date(application.proof.created_at).toLocaleString()}</small></span></div>
            <h3>Claim scope</h3><pre>{JSON.stringify(application.proof.scope, null, 2)}</pre>{typeof application.proof.scope.sourceUrl === "string" && application.proof.scope.sourceUrl.startsWith("http") && <div className="claim-source-link"><span className="panel-kicker">PRIMARY SOURCE / EXPLORER</span><a href={application.proof.scope.sourceUrl} target="_blank" rel="noopener noreferrer">OPEN SOURCE LINK <span aria-hidden="true">↗</span></a><small>Open this link to inspect the original source. Confirm the domain and evidence before making a decision.</small></div>}<h3>Submitter evidence notes</h3><p>{application.proof.evidence_notes}</p>
            <h3>Evidence files ({application.evidence.length})</h3>{application.evidence.length === 0 ? <p className="empty-copy">No evidence files have been attached.</p> : application.evidence.map(item => <div className="admin-reviewer" key={item.id}><span><strong>{item.media_type} · {(item.byte_size / 1024).toFixed(1)} KB</strong><small>{item.status} · SHA-256 {item.content_sha256}</small><small>Received {new Date(item.received_at).toLocaleString()}</small></span>{item.downloadUrl ? <a className="login-button" href={item.downloadUrl} target="_blank" rel="noreferrer">OPEN EVIDENCE ↗</a> : <small>File unavailable or still processing</small>}</div>)}
            <section className="admin-message-panel"><h3>Response to submitter</h3><p className="empty-copy">Send feedback or request additional evidence. The submitter can read and reply to this message from the matching application in My Submissions. This does not change the independent verification outcome.</p>{messages.length === 0 ? <p className="empty-copy">No messages sent yet.</p> : messages.map(item => <div className="admin-reviewer" key={item.id}><span><strong>{item.sender_name} · {item.sender_role}</strong><p>{item.message}</p></span><small>{new Date(item.created_at).toLocaleString()}</small></div>)}<form className="proof-form review-form" onSubmit={sendMessage}><label>Write a message<textarea value={messageDraft} onChange={event => setMessageDraft(event.target.value)} minLength={2} maxLength={4000} rows={4} required placeholder="Explain what needs clarification or what additional evidence is required." /></label><button className="submit-button" type="submit" disabled={sendingMessage || messageDraft.trim().length < 2}>{sendingMessage ? "SENDING…" : "SEND RESPONSE TO SUBMITTER"}</button></form></section>\n            <h3>Independent review history ({application.reviews.length})</h3>{application.reviews.length === 0 ? <p className="empty-copy">No reviewer decisions recorded.</p> : application.reviews.map(item => <div className="admin-reviewer" key={item.assignment_id}><span><strong>{item.reviewer} · {item.decision ?? item.assignment_status}</strong><small>{item.reviewer_pi_uid} · Assigned {new Date(item.assigned_at).toLocaleString()}</small>{item.rationale && <p>{item.rationale}</p>}</span><small>{item.submitted_at ? new Date(item.submitted_at).toLocaleString() : "Awaiting decision"}</small></div>)}
            {application.passport && <><h3>Issued Proof Passport</h3><p><strong>{application.passport.passport_code}</strong> · {application.passport.status}</p><p>{application.passport.outcome_summary}</p></>}
          </section>}
          {!application && <>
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
        </>}
      </section>
      <footer className="footer"><span>PROOFGRID · EVIDENCE FIRST</span><span>PI STAGING / TESTNET</span></footer>
    </main>
  );
}
