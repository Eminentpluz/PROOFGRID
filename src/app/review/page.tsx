"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { initializePiSDK } from "@/lib/pi-client";
import { formatProofCategory } from "@/lib/proof-categories";

type EvidenceItem = { id: string; mediaType: string; byteSize: number; receivedAt: string };
type Assignment = {
  assignment_id: string;
  assignment_status: string;
  due_at: string | null;
  proof_id: string;
  title: string;
  description: string;
  category: string;
  scope: { location?: string; observedAt?: string; sourceUrl?: string | null };
  evidence_notes: string;
  proof_status: string;
  created_at: string;
  evidence: EvidenceItem[];
};
type QueueResponse = { success: boolean; reviewer?: string; assignments?: Assignment[]; reviewerEnabled?: boolean; notice?: string; error?: string };

function formatDate(value: string | null) {
  if (!value) return "No deadline";
  return new Date(value).toLocaleString();
}

export default function ReviewPage() {
  const [token, setToken] = useState("");
  const [reviewer, setReviewer] = useState("");
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [selected, setSelected] = useState<Assignment | null>(null);
  const [decision, setDecision] = useState<"CONFIRM" | "REJECT" | "INCONCLUSIVE">("CONFIRM");
  const [rationale, setRationale] = useState("");
  const [evidenceReferences, setEvidenceReferences] = useState<string[]>([]);
  const [evidenceUrls, setEvidenceUrls] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function loadQueue() {
    setBusy(true); setError(""); setMessage("");
    try {
      const pi = await initializePiSDK();
      const auth = await pi.authenticate(["username"], () => undefined);
      const response = await fetch("/api/reviews", { headers: { Authorization: `Bearer ${auth.accessToken}` }, cache: "no-store" });
      const data = await response.json() as QueueResponse;
      if (!response.ok || !data.success) throw new Error(data.error ?? "Could not load reviewer assignments.");
      setToken(auth.accessToken);
      setReviewer(data.reviewer ?? auth.user.username);
      setAssignments(data.assignments ?? []);
      setMessage(data.notice ?? "");
      setSelected(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Pi sign-in failed.");
    } finally { setBusy(false); }
  }

  async function requestEvidenceUrl(id: string) {
    setError("");
    try {
      const response = await fetch(`/api/reviews/evidence/${id}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
      const data = await response.json() as { success: boolean; url?: string; error?: string };
      if (!response.ok || !data.success || !data.url) throw new Error(data.error ?? "Evidence could not be opened.");
      setEvidenceUrls((current) => ({ ...current, [id]: data.url as string }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Evidence could not be opened."); }
  }

  function toggleEvidence(id: string) {
    setEvidenceReferences((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  async function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !token) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(`/api/reviews/${selected.assignment_id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessToken: token, decision, rationale, evidenceReferences }),
      });
      const data = await response.json() as { success: boolean; error?: string; consensus?: { outcome: string; completedReviews: number; requiredReviews: number } };
      if (!response.ok || !data.success) throw new Error(data.error ?? "Review submission failed.");
      setMessage(`Review recorded. Current consensus: ${data.consensus?.outcome ?? "UNDER_REVIEW"} (${data.consensus?.completedReviews ?? 0}/${data.consensus?.requiredReviews ?? 3} reviews).`);
      setAssignments((current) => current.filter((item) => item.assignment_id !== selected.assignment_id));
      setSelected(null); setRationale(""); setEvidenceReferences([]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Review submission failed.");
    } finally { setBusy(false); }
  }

  return (
    <main className="shell">
      <header className="topbar">
        <Link className="brand" href="/"><img className="brand-mark" src="/proofgrid-mark.svg" alt="" /><span>PROOFGRID</span></Link>
        <span className="network-pill"><i className="dot" /> PI TESTNET</span>
      </header>
      <section className="review-wrap">
        <Link className="back-link" href="/">← Back to overview</Link>
        <div className="eyebrow">INDEPENDENT VERIFICATION</div>
        <h1>Reviewer workspace.</h1>
        <p className="hero-copy">Assess only the claim and available evidence. Your decision is recorded against your Pi identity and contributes to independent consensus.</p>
        <div className="review-toolbar panel">
          <div><div className="panel-kicker">REVIEWER IDENTITY</div><div className="panel-title">{reviewer || "Not connected"}</div></div>
          <button className="login-button" onClick={loadQueue} disabled={busy}>{busy ? "LOADING..." : reviewer ? "REFRESH QUEUE" : "SIGN IN WITH PI"}</button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {message && <p className="review-success" role="status">{message}</p>}
        {reviewer && <div className="review-layout">
          <section className="panel review-list">
            <div className="panel-head"><span className="panel-title">Assigned claims</span><span className="panel-kicker">{assignments.length} OPEN</span></div>
            {assignments.length === 0 ? <div className="empty-state"><div className="empty-title">No claims assigned</div><p className="empty-copy">New eligible assignments will appear here when the queue is refreshed.</p></div> :
              assignments.map((item) => <button key={item.assignment_id} className={`assignment-card ${selected?.assignment_id === item.assignment_id ? "selected" : ""}`} onClick={() => { setSelected(item); setRationale(""); setEvidenceReferences([]); }}>
                <span className="panel-kicker">{formatProofCategory(item.category)}</span><strong>{item.title}</strong><span>{item.scope?.location ?? "Location not supplied"}</span><small>Due {formatDate(item.due_at)}</small>
              </button>)}
          </section>
          <section className="panel review-detail">
            {!selected ? <div className="empty-state"><div className="empty-title">Select an assigned claim</div><p className="empty-copy">Read its scope and evidence before submitting an independent decision.</p></div> :
              <>
                <div className="panel-kicker">CLAIM DETAIL · {selected.proof_id.slice(0, 8).toUpperCase()}</div>
                <h2>{selected.title}</h2>
                <p className="review-description">{selected.description}</p>
                {selected.scope?.sourceUrl && <div className="claim-source-link"><span className="panel-kicker">PRIMARY SOURCE / EXPLORER</span><a href={selected.scope.sourceUrl} target="_blank" rel="noopener noreferrer">OPEN SOURCE LINK <span aria-hidden="true">↗</span></a><small>Opens the submitter-provided source in a new tab. Verify the URL and page content independently.</small></div>}
                <div className="review-facts"><div><span>LOCATION</span><strong>{selected.scope?.location ?? "Not supplied"}</strong></div><div><span>OBSERVED</span><strong>{selected.scope?.observedAt ? formatDate(selected.scope.observedAt) : "Not supplied"}</strong></div><div><span>DEADLINE</span><strong>{formatDate(selected.due_at)}</strong></div></div>
                <div className="evidence-notes"><span className="panel-kicker">SUBMITTER&apos;S EVIDENCE NOTES</span><p>{selected.evidence_notes}</p></div>
                <div className="evidence-list"><span className="panel-kicker">AVAILABLE EVIDENCE REFERENCES</span>
                  {selected.evidence.length === 0 ? <p className="form-help">No uploaded evidence is currently available. Review the claim cautiously.</p> :
                    selected.evidence.map((item) => <label key={item.id} className="evidence-choice"><input type="checkbox" checked={evidenceReferences.includes(item.id)} onChange={() => toggleEvidence(item.id)} /><span>{item.mediaType} · {(item.byteSize / 1024).toFixed(1)} KB</span><code>{item.id.slice(0, 8)}…</code>{evidenceUrls[item.id] ? <a className="evidence-open" href={evidenceUrls[item.id]} target="_blank" rel="noreferrer">OPEN FILE ↗</a> : <button className="evidence-open" type="button" onClick={() => requestEvidenceUrl(item.id)}>GET SECURE LINK</button>}</label>)}
                </div>
                <form className="proof-form review-form" onSubmit={submitReview}>
                  <label>Independent decision<select value={decision} onChange={(event) => setDecision(event.target.value as typeof decision)}><option value="CONFIRM">Confirm claim</option><option value="REJECT">Reject claim</option><option value="INCONCLUSIVE">Inconclusive</option></select></label>
                  <label>Reason for your decision<textarea value={rationale} onChange={(event) => setRationale(event.target.value)} minLength={10} maxLength={3000} required rows={4} placeholder="Explain what the evidence supports, contradicts, or fails to establish." /></label>
                  <button className="submit-button" type="submit" disabled={busy || rationale.trim().length < 10}>{busy ? "SUBMITTING..." : "SUBMIT INDEPENDENT REVIEW"}</button>
                </form>
              </>}
          </section>
        </div>}
        <p className="form-help review-footnote">AI-assisted signals are advisory only. The final outcome is calculated from independent human reviews under the published consensus policy.</p>
      </section>
      <footer className="footer"><span>PROOFGRID · EVIDENCE FIRST</span><span>PI STAGING / TESTNET</span></footer>
    </main>
  );
}
