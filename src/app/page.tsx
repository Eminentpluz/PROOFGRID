"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { initializePiSDK } from "@/lib/pi-client";
import { PROOF_CATEGORIES } from "@/lib/proof-categories";
import SubmitterNotificationBell from "@/components/SubmitterNotificationBell";

type PiLoginResponse = { success: boolean; user?: { uid: string; username: string }; error?: string };
type NetworkOverview = { success: boolean; stats: { totalProofs: number; verifiedProofs: number; underReview: number; activeReviewers: number }; activity: { type: string; proofId: string; occurredAt: string }[] };
const activityLabels: Record<string, string> = { PROOF_SUBMITTED: "Proof submitted", INDEPENDENT_REVIEW_SUBMITTED: "Independent review submitted", PROOF_PASSPORT_ISSUED: "Proof Passport issued" };

const categories = PROOF_CATEGORIES;

export default function HomePage() {
  const [username, setUsername] = useState<string | null>(null);
  const [piUid, setPiUid] = useState<string | null>(null);
  const [accessToken, setAccessToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [network, setNetwork] = useState<NetworkOverview | null>(null);
  const [networkUnavailable, setNetworkUnavailable] = useState(false);
  const [isMainnet, setIsMainnet] = useState<boolean | null>(null);

  useEffect(() => {
    setIsMainnet(window.location.hostname === "proofgrid-mainnet.vercel.app");
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/network/overview", { cache: "no-store" }).then(async (response) => {
      const data = await response.json() as NetworkOverview;
      if (!response.ok || !data.success) throw new Error("Network metrics unavailable");
      if (active) setNetwork(data);
    }).catch(() => { if (active) setNetworkUnavailable(true); });
    return () => { active = false; };
  }, []);

  async function signInWithPi() {
    setError(null);
    setBusy(true);
    try {
      const pi = await initializePiSDK();
      const auth = await pi.authenticate(["username"], () => undefined);
      const response = await fetch("/api/pi/auth", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessToken: auth.accessToken }),
      });
      const result = await response.json() as PiLoginResponse;
      if (!response.ok || !result.success || !result.user) throw new Error(result.error ?? "Pi sign-in could not be verified.");
      setUsername(result.user.username);
      setPiUid(result.user.uid);
      setAccessToken(auth.accessToken);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Pi sign-in failed.");
    } finally { setBusy(false); }
  }

  return (
    <main className="pg-app">
      <aside className="pg-sidebar">
        <Link className="pg-logo" href="/" aria-label="PROOFGRID home"><img className="pg-logo-symbol" src="/proofgrid-mark.svg" alt="" /><span>PROOF<span className="pg-logo-accent">GRID</span></span></Link>
        <div className="pg-side-label">WORKSPACE</div>
        <nav className="pg-nav" aria-label="Main navigation">
          <a className="pg-nav-item active" href="#overview"><span>◫</span> Overview</a>
          <a className="pg-nav-item" href="#profile"><span>◎</span> My profile</a>
          <Link className="pg-nav-item" href="/submit"><span>＋</span> Submit a proof</Link>
          <Link className="pg-nav-item" href="/my-submissions"><span>▤</span> My submissions</Link>
          <Link className="pg-nav-item" href="/premium"><span>✦</span> Premium</Link>
        </nav>
        <div className="pg-side-label pg-side-label-spaced">PROOF NETWORK</div>
        <nav className="pg-nav" aria-label="Proof network">
          <a className="pg-nav-item" href="#categories"><span>▦</span> Categories</a>
          <a className="pg-nav-item" href="#process"><span>⌘</span> How it works</a>
        </nav>
        <div className="pg-sidebar-bottom">
          <div className="pg-network-card"><span className="pg-live-dot" /><div><strong>{isMainnet === null ? "Pi Network" : isMainnet ? "Pi Mainnet" : "Pi Testnet"}</strong><small>{isMainnet === null ? "Checking network…" : isMainnet ? "Production network" : "Staging environment"}</small></div><span className="pg-network-arrow">↗</span></div>
          <div className="pg-sidebar-foot">PROOFGRID <span>BUILD 0.1</span></div>
        </div>
      </aside>

      <div className="pg-main">
        <header className="pg-header">
          <div className="pg-mobile-brand"><img className="pg-logo-symbol" src="/proofgrid-mark.svg" alt="" /><strong>PROOF<span className="pg-logo-accent">GRID</span></strong></div>
          <div className="pg-breadcrumb"><span>Workspace</span><b>/</b><strong>Overview</strong></div>
          <div className="pg-header-actions">
            <span className="pg-testnet-chip"><i /> {isMainnet === null ? "NETWORK" : isMainnet ? "MAINNET" : "TESTNET"}</span>
            {accessToken && <SubmitterNotificationBell token={accessToken} />}
            {accessToken && <Link className="pg-connect" href="/my-submissions">MY SUBMISSIONS</Link>}
            <button className="pg-connect" onClick={signInWithPi} disabled={busy}>{busy ? "CONNECTING…" : username ? `π ${username}` : "CONNECT PI WALLET"}</button>
          </div>
        </header>

        <div className="pg-content" id="overview">
          <section className="pg-welcome">
            <div className="pg-welcome-copy">
              <div className="pg-eyebrow"><span /> DECENTRALIZED VERIFICATION INFRASTRUCTURE</div>
              <h1>Trust, built on<br /><em>verifiable reality.</em></h1>
              <p>Turn real-world observations into independently reviewed, reusable proofs. Evidence first. Human consensus. Auditable outcomes.</p>
              <div className="pg-hero-actions">
                <Link className="pg-primary-btn" href="/submit">＋ <span>Submit a proof</span> <b>↗</b></Link>
              </div>
            </div>
            <div className="pg-orbit-art" data-active={Boolean(network?.stats.underReview || network?.stats.verifiedProofs)} aria-hidden="true">
              <div className="pg-orbit-ring ring-one" /><div className="pg-orbit-ring ring-two" /><div className="pg-orbit-ring ring-three" />
              <div className="pg-orbit-core"><span className="pg-core-check">✓</span><small>CONSENSUS<br />ENGINE</small></div>
              <i className="pg-orbit-node node-one" /><i className="pg-orbit-node node-two" /><i className="pg-orbit-node node-three" />
              <span className="pg-orbit-caption">REAL WORLD <b>×</b> ON-CHAIN TRUST</span>
            </div>
          </section>

          <section className="pg-card pg-profile-card" id="profile" aria-label="Pi user profile">
            <div className="pg-section-head"><div><span className="pg-section-kicker">YOUR PROOFGRID IDENTITY</span><h2>Pi profile</h2></div><span className={username ? "pg-profile-status connected" : "pg-profile-status"}><i /> {username ? "PI ACCOUNT CONNECTED" : "NOT CONNECTED"}</span></div>
            {username && piUid ? <div className="pg-profile-grid">
              <div className="pg-profile-field"><span>PI USERNAME</span><strong>@{username}</strong><small>Username registered with Pi Network</small></div>
              <div className="pg-profile-field"><span>PI UID</span><strong className="pg-uid-value">{piUid}</strong><small>Unique account identifier</small><button type="button" onClick={() => navigator.clipboard.writeText(piUid)}>COPY UID</button></div>
            </div> : <div className="pg-profile-empty"><div><strong>Connect your Pi account to view your profile</strong><p>Your Pi username and unique Pi UID will appear here automatically after authentication. PROOFGRID does not request your Pi password.</p></div><button className="pg-connect" onClick={signInWithPi} disabled={busy}>{busy ? "CONNECTING…" : "CONNECT PI ACCOUNT"}</button></div>}
          </section>
          <section className="pg-stats" aria-label="Live network metrics">
            <article className="pg-stat-card"><div className="pg-stat-top"><span>TOTAL PROOFS</span><i>◈</i></div><strong>{network ? network.stats.totalProofs.toLocaleString() : networkUnavailable ? "—" : "…"}</strong><small>{network ? network.stats.totalProofs === 0 ? "Be the first to submit a proof" : "Claims registered on the network" : networkUnavailable ? "Live metrics unavailable" : "Connecting to live data"}</small></article>
            <article className="pg-stat-card"><div className="pg-stat-top"><span>VERIFIED PASSPORTS</span><i>✓</i></div><strong>{network ? network.stats.verifiedProofs.toLocaleString() : networkUnavailable ? "—" : "…"}</strong><small>{network ? network.stats.verifiedProofs === 0 ? "Awaiting first consensus" : "Issued after human consensus" : networkUnavailable ? "Live metrics unavailable" : "Connecting to live data"}</small></article>
            <article className="pg-stat-card"><div className="pg-stat-top"><span>UNDER REVIEW</span><i>◷</i></div><strong>{network ? network.stats.underReview.toLocaleString() : networkUnavailable ? "—" : "…"}</strong><small>{network ? network.stats.underReview === 0 ? "No claims currently in review" : "Claims awaiting reviewer decisions" : networkUnavailable ? "Live metrics unavailable" : "Connecting to live data"}</small></article>
            <article className="pg-stat-card"><div className="pg-stat-top"><span>ASSIGNED REVIEWERS</span><i>⌘</i></div><strong>{network ? network.stats.activeReviewers.toLocaleString() : networkUnavailable ? "—" : "…"}</strong><small>{network ? network.stats.activeReviewers === 0 ? "No open reviewer assignments" : "Reviewers with open assignments" : networkUnavailable ? "Live metrics unavailable" : "Connecting to live data"}</small></article>
          </section>

          <section className="pg-lower-grid">
            <article className="pg-card pg-activity-card">
              <div className="pg-section-head"><div><span className="pg-section-kicker">VERIFIABLE EVENT LOG</span><h2>Network audit trail</h2></div><span className={network ? "pg-feed-status" : "pg-unavailable"}><i /> {network ? "LIVE DATABASE" : networkUnavailable ? "DATA UNAVAILABLE" : "CONNECTING"}</span></div>
              {!network ? <div className="pg-activity-empty"><div className="pg-empty-graphic"><span>⌁</span><i /><b /></div><strong>{networkUnavailable ? "Audit trail unavailable" : "Connecting to the proof ledger"}</strong><p>{networkUnavailable ? "The database did not return live activity. No events are being fabricated." : "Recent proof, review and passport events will appear here."}</p>{networkUnavailable && <button className="pg-retry-btn" onClick={() => window.location.reload()}>Retry connection ↻</button>}</div> :
                network.activity.length === 0 ? <div className="pg-activity-empty"><div className="pg-empty-graphic"><span>⌁</span><i /><b /></div><strong>0 events recorded</strong><p>The audit trail is ready. Your first proof submission will create the first verifiable event.</p><Link href="/submit">Create the first proof <span>↗</span></Link></div> :
                <div className="pg-audit-list">{network.activity.map((event) => <div className="pg-audit-row" key={event.type + event.proofId + event.occurredAt}><span className="pg-audit-marker">{event.type === "PROOF_PASSPORT_ISSUED" ? "✓" : event.type === "INDEPENDENT_REVIEW_SUBMITTED" ? "◈" : "+"}</span><div className="pg-audit-copy"><strong>{activityLabels[event.type] ?? "Network event"}</strong><small>Proof {event.proofId.slice(0, 8).toUpperCase()}</small></div><time dateTime={event.occurredAt}>{new Date(event.occurredAt).toLocaleString()}</time></div>)}</div>}
            </article>
            <article className="pg-card pg-process-card" id="process">
              <div className="pg-section-head"><div><span className="pg-section-kicker">HOW IT WORKS</span><h2>Verification flow</h2></div><span className="pg-card-index">01 — 04</span></div>
              <div className="pg-flow-list">
                <div className="pg-flow-item"><span>01</span><div><strong>Submit a claim</strong><small>Document a specific real-world observation.</small></div><b>↗</b></div>
                <div className="pg-flow-item"><span>02</span><div><strong>Independent review</strong><small>Peers assess evidence separately.</small></div><b>↗</b></div>
                <div className="pg-flow-item"><span>03</span><div><strong>Reach consensus</strong><small>Review decisions produce an auditable outcome.</small></div><b>↗</b></div>
                <div className="pg-flow-item"><span>04</span><div><strong>Issue Proof Passport</strong><small>Reusable, versioned proof record.</small></div><b>↗</b></div>
              </div>
            </article>
          </section>

          <section className="pg-card pg-categories-card" id="categories">
            <div className="pg-section-head"><div><span className="pg-section-kicker">WEB3 VERIFICATION</span><h2>Proof categories</h2></div><span className="pg-card-index">INITIAL SCOPE</span></div>
            <div className="pg-category-grid">
              {categories.map((category) => <article className="pg-category" key={category.value}><div className="pg-category-top"><span>{category.icon}</span><small>{category.count}</small></div><strong>{category.label}</strong><p>{category.detail}</p><span className="pg-category-line" /></article>)}
            </div>
          </section>
          <footer className="pg-footer"><span>© PROOFGRID · EVIDENCE FIRST</span><span><Link href="/privacy">PRIVACY</Link> · {isMainnet === null ? "PI NETWORK" : isMainnet ? "PI MAINNET" : "PI STAGING / TESTNET"} {isMainnet === false && <><i /> TEST PI HAS NO REAL-VALUE</>}</span></footer>
          {error && <p className="pg-error" role="alert">{error}</p>}
        </div>
      </div>

      <nav className="pg-mobile-dock" aria-label="Mobile navigation">
        <a className="selected" href="#overview"><span>◫</span><small>Home</small></a>
        <Link href="/submit"><span>＋</span><small>Submit</small></Link>
        <Link href="/my-submissions"><span>▤</span><small>My proofs</small></Link>
        <Link href="/premium"><span>✦</span><small>Premium</small></Link>
        <a href="#categories"><span>▦</span><small>Explore</small></a>
      </nav>
    </main>
  );
}
