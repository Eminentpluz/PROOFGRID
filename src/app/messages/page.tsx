"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { initializePiSDK } from "@/lib/pi-client";

type Message = { id:string; sender_name:string; sender_role:string; message:string; created_at:string; proof_id:string; proof_title:string; proof_status:string };

export default function MessagesPage() {
  const [messages,setMessages] = useState<Message[]>([]);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [username,setUsername] = useState("");

  const connect = useCallback(async () => {
    setBusy(true); setError("");
    try {
      const pi = await initializePiSDK();
      const auth = await pi.authenticate(["username"], () => undefined);
      setUsername(auth.user.username);
      const response = await fetch("/api/messages",{headers:{Authorization:"Bearer "+auth.accessToken},cache:"no-store"});
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error ?? "Messages could not be loaded.");
      setMessages(data.messages ?? []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Pi sign-in failed."); }
    finally { setBusy(false); }
  },[]);

  useEffect(() => { void connect(); },[connect]);

  return <main className="shell library-shell">
    <header className="topbar"><Link className="brand" href="/"><img className="brand-mark" src="/proofgrid-mark.svg" alt="" /><span>PROOFGRID</span></Link><span className="network-pill"><i className="dot" /> PI TESTNET</span></header>
    <section className="library-wrap">
      <Link className="back-link" href="/library">← Evidence Library</Link>
      <div className="eyebrow">SUBMISSION SUPPORT</div><h1 className="library-title">Messages.</h1>
      <p className="library-intro">Read messages from the PROOFGRID administration team about your submissions.</p>
      <div className="library-profile"><div><span className="panel-kicker">CONNECTED PI ACCOUNT</span><strong>{username ? "@"+username : "Connect your Pi account"}</strong></div><button className="login-button" onClick={connect} disabled={busy}>{busy ? "LOADING…" : "REFRESH MESSAGES"}</button></div>
      {error && <p className="error" role="alert">{error}</p>}
      {busy && messages.length===0 ? <div className="library-empty">Loading messages…</div> : messages.length===0 ? <div className="library-empty"><strong>No messages yet</strong><p>Any response from an admin about your submissions will appear here.</p></div> :
        <div className="library-grid">{messages.map(item=><article className="library-file-card" key={item.id}><div className="library-file-top"><span className="library-file-kind">{item.sender_role==="ADMIN" ? "PROOFGRID ADMIN" : "YOU"}</span><span className="library-status">{item.proof_status.replaceAll("_"," ")}</span></div><strong className="library-file-name">{item.proof_title}</strong><p>{item.message}</p><div className="library-file-meta"><span>{item.sender_name}</span><time>{new Date(item.created_at).toLocaleString()}</time></div></article>)}</div>}
    </section><footer className="footer"><span>PROOFGRID · EVIDENCE FIRST</span><span>PI STAGING / TESTNET</span></footer>
  </main>;
}
