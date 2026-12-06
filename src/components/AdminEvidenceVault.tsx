"use client";
import { useCallback, useEffect, useState } from "react";

type Item = { id: string; media_type: string; byte_size: number; content_sha256: string; received_at: string; evidence_status: string; proof_id: string; proof_title: string; category: string; proof_status: string; submitter: string; submitter_pi_uid: string; file_name: string; deleted_at: string | null; downloadUrl: string | null };
type Tab = "all" | "verified" | "trash";
export default function AdminEvidenceVault({ token }: { token: string }) {
  const [tab, setTab] = useState<Tab>("all");
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const load = useCallback(async (next = tab) => {
    if (!token) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/evidence?tab=" + next, { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error ?? "Evidence could not be loaded.");
      setItems(data.evidence ?? []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Evidence could not be loaded."); }
    finally { setBusy(false); }
  }, [token, tab]);
  useEffect(() => { void load(tab); }, [token, tab]);
  async function act(item: Item, action: "trash" | "restore" | "permanent") {
    if (working) return;
    if (action === "permanent" && !window.confirm("Permanently delete this stored evidence file? Its audit record will remain, but the file cannot be recovered.")) return;
    setWorking(item.id); setError(""); setNotice("");
    try {
      const response = action === "restore"
        ? await fetch("/api/admin/evidence", { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ action: "restore", evidenceId: item.id }) })
        : await fetch("/api/admin/evidence", { method: "DELETE", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ evidenceId: item.id, permanent: action === "permanent" }) });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error ?? "Evidence action failed.");
      setNotice(action === "restore" ? "Evidence restored." : action === "permanent" ? "Evidence permanently deleted." : "Evidence moved to Recycle Bin.");
      await load(tab);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Evidence action failed."); }
    finally { setWorking(""); }
  }
  const verifiedCount = items.filter(item => item.proof_status === "VERIFIED" && item.evidence_status === "AVAILABLE").length;
  return <section className="panel admin-section">
    <div className="panel-head"><span className="panel-title">Evidence management</span><span className="panel-kicker">ADMIN ONLY · PRIVATE FILES</span></div>
    <p className="empty-copy">All submitted evidence, verified files and the Recycle Bin are managed here. This workspace is not visible to public visitors or submitters.</p>
    <div className="library-tabs" role="tablist" aria-label="Admin evidence filters">
      <button type="button" className={tab === "all" ? "active" : ""} onClick={() => setTab("all")}>All Evidence</button>
      <button type="button" className={tab === "verified" ? "active" : ""} onClick={() => setTab("verified")}>Verified</button>
      <button type="button" className={tab === "trash" ? "active" : ""} onClick={() => setTab("trash")}>Recycle Bin</button>
      <button type="button" className="login-button" onClick={() => void load(tab)} disabled={busy}>REFRESH</button>
    </div>
    {error && <p className="error" role="alert">{error}</p>}{notice && <p className="review-success" role="status">{notice}</p>}
    {busy && items.length === 0 ? <p className="empty-copy">Loading evidence…</p> : items.length === 0 ? <p className="empty-copy">No evidence in this view.</p> :
      <div className="admin-evidence-list">{items.map(item => <article className="admin-evidence-row" key={item.id}>
        <div><strong>{item.file_name}</strong><small>{item.media_type} · {(item.byte_size / 1024).toFixed(1)} KB · {item.evidence_status}</small><small>Application: {item.proof_title} · {item.proof_status}</small><small>Submitted by {item.submitter} · {item.submitter_pi_uid}</small><small>SHA-256 {item.content_sha256}</small></div>
        <div className="admin-evidence-actions">{item.downloadUrl && tab !== "trash" && <a className="login-button" href={item.downloadUrl} target="_blank" rel="noreferrer">OPEN FILE ↗</a>}
          {tab === "trash" ? <><button className="login-button" disabled={Boolean(working)} onClick={() => void act(item, "restore")}>RESTORE</button><button className="login-button danger" disabled={Boolean(working)} onClick={() => void act(item, "permanent")}>DELETE FOREVER</button></> :
            <button className="login-button" disabled={Boolean(working) || item.proof_status === "UNDER_REVIEW"} onClick={() => void act(item, "trash")}>MOVE TO BIN</button>}
        </div>
      </article>)}</div>}
  </section>;
}
