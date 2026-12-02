"use client";
import { useState } from "react";
import Link from "next/link";

type PiLoginResponse = { success: boolean; user?: { uid: string; username: string }; error?: string };

export default function HomePage() {
  const [username, setUsername] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signInWithPi() {
    setError(null);
    if (!window.Pi) { setError("Pi SDK is not available. Open this app through the Pi Sandbox."); return; }
    setBusy(true);
    try {
      const auth = await window.Pi.authenticate(["username"], () => undefined);
      const response = await fetch("/api/pi/auth", {
        method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({accessToken:auth.accessToken}),
      });
      const result = await response.json() as PiLoginResponse;
      if (!response.ok || !result.success || !result.user) throw new Error(result.error ?? "Pi sign-in could not be verified.");
      setUsername(result.user.username);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Pi sign-in failed.");
    } finally { setBusy(false); }
  }

  return (
    <main className="shell">
      <header className="topbar">
        <Link className="brand" href="/" aria-label="PROOFGRID home"><span className="brand-mark">P</span><span>PROOFGRID</span></Link>
        <div className="top-actions">
          <span className="network-pill"><i className="dot" /> PI TESTNET</span>
          <button className="login-button" onClick={signInWithPi} disabled={busy}>{busy ? "CONNECTING..." : username ? `π ${username}` : "SIGN IN WITH PI"}</button>
        </div>
      </header>
      <section className="hero">
        <div className="eyebrow">DECENTRALIZED REAL-WORLD VERIFICATION</div>
        <h1>Proof you can<br />build on.</h1>
        <p className="hero-copy">A peer-to-peer network turning real-world observations into independently reviewed, reusable proofs. Evidence first. Human consensus. Auditable outcomes.</p>
        <p className="notice">STAGING ENVIRONMENT · TEST PI ONLY · NO REAL-VALUE TRANSACTIONS</p>
        <div className="hero-actions"><Link className="submit-button" href="/submit">SUBMIT A PROOF <span aria-hidden="true">↗</span></Link><Link className="review-link" href="/review">OPEN REVIEWER WORKSPACE ↗</Link><span className="action-note">Pi sign-in required to register a claim or review</span></div>
        {error && <p className="error" role="alert">{error}</p>}
      </section>
      <section className="dashboard-grid" aria-label="Network dashboard">
        <article className="panel metric"><div className="panel-kicker">Network proofs</div><div className="metric-value">—</div><div className="metric-note">Awaiting live network connection</div></article>
        <article className="panel metric"><div className="panel-kicker">Under review</div><div className="metric-value">—</div><div className="metric-note">No fabricated activity</div></article>
        <article className="panel metric"><div className="panel-kicker">Active reviewers</div><div className="metric-value">—</div><div className="metric-note">Live data not connected</div></article>
        <article className="panel metric"><div className="panel-kicker">Pi network</div><div className="metric-value" style={{fontSize:18}}>TESTNET</div><div className="metric-note">Staging · Test Pi</div></article>
        <article className="panel main-panel">
          <div className="panel-head"><span className="panel-title">Proof activity</span><span className="panel-kicker">LIVE FEED · NOT CONNECTED</span></div>
          <div className="empty-state"><div className="empty-icon">⌁</div><div className="empty-title">The network is being initialized</div><p className="empty-copy">Verified claims and review events will appear here once the proof submission and consensus services are connected.</p></div>
        </article>
        <article className="panel side-panel">
          <div className="panel-head"><span className="panel-title">Verification pipeline</span><span className="panel-kicker">CORE FLOW</span></div>
          <div className="steps">
            <div className="step"><div className="step-num">01</div><div><strong>Submit evidence</strong><span>Pioneers document a scoped real-world claim.</span></div></div>
            <div className="step"><div className="step-num">02</div><div><strong>Independent review</strong><span>Eligible peers assess evidence independently.</span></div></div>
            <div className="step"><div className="step-num">03</div><div><strong>Reach an outcome</strong><span>Consensus may verify, reject, or mark inconclusive.</span></div></div>
            <div className="step"><div className="step-num">04</div><div><strong>Issue Proof Passport</strong><span>A versioned record is made available to developers.</span></div></div>
          </div>
        </article>
        <article className="panel wide-panel">
          <div className="panel-head"><span className="panel-title">Proof categories</span><span className="panel-kicker">INITIAL SCOPE</span></div>
          <div className="steps" style={{gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))"}}>
            <div className="step"><div className="step-num">01</div><div><strong>Infrastructure</strong><span>Road conditions, flooding, public works.</span></div></div>
            <div className="step"><div className="step-num">02</div><div><strong>Essential services</strong><span>Power, fuel, and service availability.</span></div></div>
            <div className="step"><div className="step-num">03</div><div><strong>Local commerce</strong><span>Business status and product availability.</span></div></div>
            <div className="step"><div className="step-num">04</div><div><strong>Public projects</strong><span>Construction and project progress.</span></div></div>
          </div>
        </article>
      </section>
      <footer className="footer"><span>PROOFGRID · EVIDENCE FIRST</span><span>PI STAGING / TESTNET</span></footer>
    </main>
  );
}
