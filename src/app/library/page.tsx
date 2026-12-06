"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { initializePiSDK } from "@/lib/pi-client";

type EvidenceItem = {
  id: string; proofId: string; mediaType: string; byteSize: number; sha256: string;
  evidenceStatus: string; receivedAt: string; proofTitle: string; category: string;
  proofStatus: string; fileName: string; deletedAt: string | null;
};
type LibraryResponse = { success: boolean; evidence?: EvidenceItem[]; error?: string };
type Tab = "verified" | "all" | "trash";

function prettySize(bytes: number) {
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + " KB";
  return (bytes / 1024 / 1024).toFixed(2) + " MB";
}
function fileKind(type: string) {
  if (type.startsWith("image/")) return "IMAGE";
  if (type.startsWith("video/")) return "VIDEO";
  if (type === "application/pdf") return "PDF";
  return "FILE";
}

export default function EvidenceLibraryPage() {
  const [token, setToken] = useState("");
  const [username, setUsername] = useState("");
  const [items, setItems] = useState<EvidenceItem[]>([]);
  const [tab, setTab] = useState<Tab>("verified");
  const [busy, setBusy] = useState(false);
  const [workingId, setWorkingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async (accessToken: string) => {
    const response = await fetch("/api/evidence/library", {
      headers: { Authorization: "Bearer " + accessToken }, cache: "no-store",
    });
    const data = await response.json() as LibraryResponse;
    if (!response.ok || !data.success) throw new Error(data.error ?? "Evidence Library could not be loaded.");
    setItems(data.evidence ?? []);
  }, []);

  const connect = useCallback(async () => {
    setBusy(true); setError(""); setNotice("");
    try {
      const pi = await initializePiSDK();
      const auth = await pi.authenticate(["username"], () => undefined);
      setToken(auth.accessToken);
      setUsername(auth.user.username);
      await load(auth.accessToken);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Pi sign-in failed.");
    } finally { setBusy(false); }
  }, [load]);

  useEffect(() => { void connect(); }, [connect]);

  const visible = useMemo(() => items.filter((item) => {
    if (tab === "trash") return Boolean(item.deletedAt);
    if (item.deletedAt) return false;
    if (tab === "verified") return item.proofStatus === "VERIFIED" && item.evidenceStatus === "AVAILABLE";
    return true;
  }), [items, tab]);

  async function remove(item: EvidenceItem) {
    if (!token || workingId) return;
    setWorkingId(item.id); setError(""); setNotice("");
    try {
      const response = await fetch("/api/evidence/" + item.id, {
        method: "DELETE", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ permanent: false }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error ?? "File could not be moved to the Recycle Bin.");
      setNotice("Moved to Recycle Bin. You can restore it any time.");
      await load(token);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not remove evidence."); }
    finally { setWorkingId(""); }
  }

  async function restore(item: EvidenceItem) {
    if (!token || workingId) return;
    setWorkingId(item.id); setError(""); setNotice("");
    try {
      const response = await fetch("/api/evidence/" + item.id, {
        method: "PATCH", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore" }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error ?? "File could not be restored.");
      setNotice("Evidence restored to your library.");
      await load(token);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not restore evidence."); }
    finally { setWorkingId(""); }
  }

  async function permanentlyDelete(item: EvidenceItem) {
    if (!token || workingId) return;
    if (!window.confirm("Permanently delete this file? The stored file cannot be recovered. Its verification audit record will remain.")) return;
    setWorkingId(item.id); setError(""); setNotice("");
    try {
      const response = await fetch("/api/evidence/" + item.id, {
        method: "DELETE", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ permanent: true }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error ?? "File could not be permanently deleted.");
      setNotice("File permanently deleted. Its verification audit record remains.");
      await load(token);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not permanently delete evidence."); }
    finally { setWorkingId(""); }
  }

  async function download(item: EvidenceItem) {
    if (!token) return;
    const popup = window.open("about:blank", "_blank");
    if (!popup) { setError("Allow pop-ups to open this private evidence file."); return; }
    setWorkingId(item.id); setError("");
    try {
      const response = await fetch("/api/evidence/" + item.id, { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !data.success || !data.url) throw new Error(data.error ?? "Download link could not be created.");
      popup.location.href = data.url;
    } catch (cause) { popup.close(); setError(cause instanceof Error ? cause.message : "Could not open file."); }
    finally { setWorkingId(""); }
  }

  const verifiedCount = items.filter((item) => !item.deletedAt && item.proofStatus === "VERIFIED" && item.evidenceStatus === "AVAILABLE").length;
  const trashCount = items.filter((item) => Boolean(item.deletedAt)).length;

  return (
    <main className="shell library-shell">
      <header className="topbar">
        <Link className="brand" href="/"><img className="brand-mark" src="/proofgrid-mark.svg" alt="" /><span>PROOFGRID</span></Link>
        <div className="library-top-actions"><span className="network-pill"><i className="dot" /> PI TESTNET</span><Link className="login-button library-submit-link" href="/messages">MESSAGES</Link><Link className="login-button library-submit-link" href="/submit">＋ NEW PROOF</Link></div>
      </header>
      <section className="library-wrap">
        <Link className="back-link" href="/">← Back to overview</Link>
        <div className="eyebrow">YOUR PRIVATE EVIDENCE VAULT</div>
        <h1 className="library-title">Evidence Library.</h1>
        <p className="library-intro">Verified evidence is automatically organised here by claim category. Keep your records, find them quickly, and manage files without losing your verification history.</p>
        <div className="library-profile">
          <div><span className="panel-kicker">CONNECTED PI ACCOUNT</span><strong>{username ? "@" + username : "Connect your Pi account"}</strong></div>
          <button className="login-button" type="button" onClick={connect} disabled={busy}>{busy ? "CONNECTING…" : username ? "REFRESH LIBRARY" : "CONNECT PI WALLET"}</button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p className="library-notice" role="status">{notice}</p>}
        <div className="library-tabs" role="tablist" aria-label="Evidence categories">
          <button type="button" className={tab === "verified" ? "active" : ""} onClick={() => setTab("verified")}>Verified Documents <b>{verifiedCount}</b></button>
          <button type="button" className={tab === "all" ? "active" : ""} onClick={() => setTab("all")}>All Evidence <b>{items.filter((item) => !item.deletedAt).length}</b></button>
          <button type="button" className={tab === "trash" ? "active" : ""} onClick={() => setTab("trash")}>Recycle Bin <b>{trashCount}</b></button>
        </div>
        {busy && items.length === 0 ? <div className="library-empty"><strong>Loading your evidence…</strong><p>Connecting securely to your Pi account.</p></div> :
          visible.length === 0 ? <div className="library-empty"><span className="library-empty-icon">{tab === "trash" ? "♲" : "▤"}</span><strong>{tab === "verified" ? "No verified documents yet" : tab === "trash" ? "Recycle Bin is empty" : "No evidence files yet"}</strong><p>{tab === "verified" ? "When a claim reaches VERIFIED through independent review, its available evidence appears here automatically, grouped by its Web3 category." : tab === "trash" ? "Files you remove will stay here until you restore or permanently delete them." : "Attach supporting files when submitting a proof. Your evidence will be organised here."}</p>{tab !== "trash" && <Link href="/submit">Submit a proof <span>↗</span></Link>}</div> :
          <div className="library-grid">{visible.map((item) => <article className="library-file-card" key={item.id}>
            <div className="library-file-top"><span className="library-file-kind">{fileKind(item.mediaType)}</span><span className={"library-status " + (item.proofStatus === "VERIFIED" ? "verified" : "")}>{item.deletedAt ? "IN RECYCLE BIN" : item.proofStatus === "VERIFIED" ? "VERIFIED" : item.proofStatus.replaceAll("_", " ")}</span></div>
            <strong className="library-file-name">{item.fileName}</strong>
            <span className="library-category">{item.category} · {prettySize(item.byteSize)}</span>
            <p className="library-proof-title">{item.proofTitle}</p>
            <div className="library-file-meta"><span>{new Date(item.receivedAt).toLocaleDateString()}</span><code>SHA-256 {item.sha256.slice(0, 12)}…</code></div>
            {item.deletedAt ? <div className="library-file-actions"><button type="button" onClick={() => void restore(item)} disabled={Boolean(workingId)}>RESTORE</button><button type="button" className="danger" onClick={() => void permanentlyDelete(item)} disabled={Boolean(workingId)}>DELETE FOREVER</button></div> :
              <div className="library-file-actions"><button type="button" onClick={() => void download(item)} disabled={Boolean(workingId) || item.evidenceStatus !== "AVAILABLE"}>OPEN FILE ↗</button><button type="button" className="quiet" onClick={() => void remove(item)} disabled={Boolean(workingId) || item.proofStatus === "UNDER_REVIEW"}>MOVE TO BIN</button></div>}
            {item.proofStatus === "UNDER_REVIEW" && !item.deletedAt && <small className="library-lock-note">Files are locked while reviewers are assessing this claim.</small>}
          </article>)}</div>}
        <div className="library-footnote">Permanent deletion removes the stored file. The claim, reviewer decisions, evidence hash and Proof Passport audit trail are retained.</div>
      </section>
      <footer className="footer"><span>PROOFGRID · PRIVATE EVIDENCE VAULT</span><span>PI TESTNET · BUILD 0.2</span></footer>
    </main>
  );
}
