"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { initializePiSDK } from "@/lib/pi-client";
import SubmitterNotificationBell from "@/components/SubmitterNotificationBell";

type Evidence = { id: string; sha256: string; mediaType: string; byteSize: number; receivedAt: string; status: string; fileName: string; downloadUrl: string | null };
type Proof = { id: string; title: string; description: string; category: string; scope: Record<string, unknown>; evidence_notes: string; status: string; created_at: string; updated_at: string; evidence_count: number; evidence: Evidence[]; passport: { passport_code: string; status: string; outcome_summary: string } | null };
type Message = { id: string; sender_name: string; sender_role: string; message: string; created_at: string };
export default function MySubmissionsPage() {
  const [token, setToken] = useState("");
  const [username, setUsername] = useState("");
  const [proofs, setProofs] = useState<Proof[]>([]);
  const [selected, setSelected] = useState<Proof | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadMessages = useCallback(async (accessToken: string, proofId: string) => {
    const response = await fetch("/api/my-submissions/" + proofId + "/messages", { headers: { Authorization: "Bearer " + accessToken }, cache: "no-store" });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error ?? "Application messages could not be loaded.");
    setMessages(data.messages ?? []);
  }, []);

  const load = useCallback(async (accessToken: string) => {
    const response = await fetch("/api/my-submissions", { headers: { Authorization: "Bearer " + accessToken }, cache: "no-store" });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error ?? "Your submissions could not be loaded.");
    setProofs(data.proofs ?? []);
    setUsername(data.username ?? "");
    const requestedId = new URLSearchParams(window.location.search).get("proofId");
    const next = (data.proofs ?? []).find((proof: Proof) => proof.id === requestedId) ?? (data.proofs ?? [])[0] ?? null;
    setSelected(next);
    if (next) await loadMessages(accessToken, next.id);
  }, [loadMessages]);

  const connect = useCallback(async () => {
    setBusy(true); setError("");
    try {
      const pi = await initializePiSDK();
      const auth = await pi.authenticate(["username"], () => undefined);
      setToken(auth.accessToken);
      await load(auth.accessToken);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Pi sign-in failed."); }
    finally { setBusy(false); }
  }, [load]);

  useEffect(() => { void connect(); }, [connect]);

  async function choose(proof: Proof) {
    setSelected(proof); setMessages([]); setDraft(""); setError("");
    try { await loadMessages(token, proof.id); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Messages could not be loaded."); }
    window.history.replaceState(null, "", "/my-submissions?proofId=" + encodeURIComponent(proof.id));
  }
  async function sendMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || draft.trim().length < 2 || sending) return;
    setSending(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/my-submissions/" + selected.id + "/messages", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ message: draft }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error ?? "Reply could not be sent.");
      setMessages(current => [...current, data.message]);
      setDraft(""); setNotice("Your reply has been sent to the PROOFGRID admin team.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Reply could not be sent."); }
    finally { setSending(false); }
  }

  return <main className="shell library-shell">
    <header className="topbar">
      <Link className="brand" href="/"><img className="brand-mark" src="/proofgrid-mark.svg" alt="" /><span>PROOFGRID</span></Link>
      <div className="library-top-actions"><span className="network-pill"><i className="dot" /> PI TESTNET</span>{token && <SubmitterNotificationBell token={token} />}<Link className="login-button library-submit-link" href="/submit">＋ NEW PROOF</Link></div>
    </header>
    <section className="library-wrap">
      <Link className="back-link" href="/">← Back to overview</Link>
      <div className="eyebrow">PRIVATE SUBMITTER WORKSPACE</div>
      <h1 className="library-title">My submissions.</h1>
      <p className="library-intro">Reopen every claim you submitted, review the exact details and evidence, and continue the conversation with the admin team.</p>
      <div className="library-profile"><div><span className="panel-kicker">CONNECTED PI ACCOUNT</span><strong>{username ? "@" + username : "Connect your Pi account"}</strong></div><button className="login-button" onClick={connect} disabled={busy}>{busy ? "LOADING…" : "REFRESH SUBMISSIONS"}</button></div>
      {error && <p className="error" role="alert">{error}</p>}{notice && <p className="review-success" role="status">{notice}</p>}
      {busy && proofs.length === 0 ? <div className="library-empty">Loading your submissions…</div> : proofs.length === 0 ? <div className="library-empty"><strong>No submissions yet</strong><p>Claims you submit using this Pi account will appear here.</p><Link href="/submit">Submit a proof ↗</Link></div> :
        <div className="pg-submissions-layout">
          <section className="panel pg-submission-list"><div className="panel-head"><strong>Your applications</strong><span className="panel-kicker">{proofs.length} TOTAL</span></div>
            {proofs.map(proof => <button type="button" key={proof.id} className={"pg-submission-choice " + (selected?.id === proof.id ? "selected" : "")} onClick={() => void choose(proof)}>
              <span className="panel-kicker">{proof.category} · {new Date(proof.created_at).toLocaleDateString()}</span><strong>{proof.title}</strong><span className={"admin-status status-" + proof.status.toLowerCase()}>{proof.status.replaceAll("_", " ")}</span><small>{proof.evidence_count} evidence file(s)</small>
            </button>)}
          </section>
          <section className="panel pg-submission-detail">
            {!selected ? <p>Select one of your applications.</p> : <>
              <div className="panel-kicker">APPLICATION · {selected.id}</div><h2>{selected.title}</h2><span className={"admin-status status-" + selected.status.toLowerCase()}>{selected.status.replaceAll("_", " ")}</span>
              <h3>What you submitted</h3><p>{selected.description}</p>
              <div className="pg-submission-facts"><div><small>CATEGORY</small><strong>{selected.category}</strong></div><div><small>SUBMITTED</small><strong>{new Date(selected.created_at).toLocaleString()}</strong></div><div><small>NETWORK / CHAIN</small><strong>{String(selected.scope?.location ?? "Not supplied")}</strong></div><div><small>OBSERVED AT</small><strong>{selected.scope?.observedAt ? new Date(String(selected.scope.observedAt)).toLocaleString() : "Not supplied"}</strong></div></div>
              {typeof selected.scope?.sourceUrl === "string" && <p><a href={String(selected.scope.sourceUrl)} target="_blank" rel="noreferrer">Open original source ↗</a></p>}
              <h3>Your evidence notes</h3><p>{selected.evidence_notes}</p>
              <h3>Evidence files ({selected.evidence.length})</h3>
              {selected.evidence.length === 0 ? <p className="empty-copy">No evidence files attached.</p> : selected.evidence.map(item => <div className="admin-reviewer" key={item.id}><span><strong>{item.fileName}</strong><small>{item.mediaType} · {(item.byteSize / 1024).toFixed(1)} KB · {item.status}</small><small>SHA-256 {item.sha256}</small></span>{item.downloadUrl ? <a className="login-button" href={item.downloadUrl} target="_blank" rel="noreferrer">OPEN FILE ↗</a> : <small>File unavailable</small>}</div>)}
              {selected.passport && <><h3>Proof Passport</h3><p><strong>{selected.passport.passport_code}</strong> · {selected.passport.status}</p><p>{selected.passport.outcome_summary}</p></>}
              <section className="admin-message-panel"><h3>Application conversation</h3><p className="empty-copy">Messages stay attached to this application. You can reply if the admin team asks for clarification or more evidence.</p>
                {messages.length === 0 ? <p className="empty-copy">No messages on this application yet.</p> : messages.map(item => <div className="admin-reviewer" key={item.id}><span><strong>{item.sender_name} · {item.sender_role === "ADMIN" ? "PROOFGRID ADMIN" : "YOU"}</strong><p>{item.message}</p></span><small>{new Date(item.created_at).toLocaleString()}</small></div>)}
                <form className="proof-form review-form" onSubmit={sendMessage}><label>Reply to admin<textarea value={draft} onChange={event => setDraft(event.target.value)} rows={3} maxLength={4000} minLength={2} required placeholder="Write your reply or provide the requested clarification…" /></label><button className="submit-button" type="submit" disabled={sending || draft.trim().length < 2}>{sending ? "SENDING…" : "SEND MESSAGE TO ADMIN"}</button></form>
              </section>
            </>}
          </section>
        </div>}
    </section><footer className="footer"><span>PROOFGRID · PRIVATE SUBMITTER WORKSPACE</span><span>PI TESTNET</span></footer>
  </main>;
}
