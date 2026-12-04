"use client";

import { useState } from "react";
import Link from "next/link";
import { initializePiSDK } from "@/lib/pi-client";

type Quote = {
  success: boolean; alreadyPremium?: boolean; orderId?: string; amountPi?: number;
  networkFeePi?: number; totalPi?: number; totalUsd?: number; piUsdPrice?: number;
  priceUpdatedAt?: string; quoteExpiresAt?: string; network?: string; testnet?: boolean; error?: string;
};

export default function PremiumPage() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [premium, setPremium] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);

  async function api(path: string, accessToken: string, payload?: Record<string, unknown>) {
    const response = await fetch(path, {
      method: payload ? "POST" : "GET",
      headers: { Authorization: \`Bearer \${accessToken}\`, ...(payload ? { "Content-Type": "application/json" } : {}) },
      body: payload ? JSON.stringify(payload) : undefined,
      cache: "no-store",
    });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error ?? "Request failed.");
    return data;
  }

  async function connectAndCheck() {
    setBusy(true); setError(""); setMessage("");
    try {
      const pi = await initializePiSDK();
      let accessToken = "";
      const auth = await pi.authenticate(["username", "payments"], (payment) => {
        const identifier = payment.identifier ?? payment.id;
        if (identifier && accessToken) {
          void api("/api/premium/recover", accessToken, { paymentId: identifier, txid: payment.transaction?.txid })
            .then(() => { setPremium(true); setMessage("Your interrupted payment has been recovered. Premium is active."); })
            .catch((cause) => setError(cause instanceof Error ? cause.message : "Payment recovery failed."));
        }
      });
      accessToken = auth.accessToken;
      const status = await api("/api/premium/status", accessToken);
      if (status.premium) { setPremium(true); setMessage("Premium is already active on this Pi account."); return; }

      const nextQuote = await api("/api/premium/quote", accessToken);
      if (nextQuote.alreadyPremium) { setPremium(true); setMessage("Premium is already active on this Pi account."); return; }
      setQuote(nextQuote);
      if (!nextQuote.orderId || !nextQuote.quoteExpiresAt || Date.now() > new Date(nextQuote.quoteExpiresAt).getTime()) {
        throw new Error("The Pi price quote expired. Please reconnect for a fresh quote.");
      }
      setMessage("Opening Pi Wallet. Review the total before approving the payment.");
      pi.createPayment({
        amount: nextQuote.amountPi,
        memo: "PROOFGRID Premium lifetime",
        metadata: { orderId: nextQuote.orderId, product: "premium_lifetime" },
      }, {
        onReadyForServerApproval: async (paymentId) => {
          try {
            await api("/api/premium/approve", accessToken, { paymentId, orderId: nextQuote.orderId });
          } catch (cause) { setError(cause instanceof Error ? cause.message : "Payment approval failed."); }
        },
        onReadyForServerCompletion: async (paymentId, txid) => {
          try {
            await api("/api/premium/complete", accessToken, { paymentId, orderId: nextQuote.orderId, txid });
            setPremium(true); setMessage("Payment verified. PROOFGRID Premium is now active on this Pi account.");
          } catch (cause) { setError(cause instanceof Error ? cause.message : "Payment completion is pending. Reconnect to recover it."); }
        },
        onCancel: () => setMessage("Payment cancelled. No Premium access was granted."),
        onError: (cause) => setError(cause instanceof Error ? cause.message : "Pi Wallet could not complete the payment."),
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not connect to Pi.");
    } finally { setBusy(false); }
  }

  return (
    <main className="shell premium-shell">
      <header className="topbar">
        <Link className="brand" href="/"><img className="brand-mark" src="/proofgrid-mark.svg" alt="" /><span>PROOFGRID</span></Link>
        <span className="network-pill"><i className="dot" /> PI {process.env.NEXT_PUBLIC_PI_NETWORK === "testnet" ? "TESTNET" : "NETWORK"}</span>
      </header>
      <section className="premium-wrap">
        <Link className="back-link" href="/">← Back to PROOFGRID</Link>
        <div className="eyebrow">PROOFGRID MEMBERSHIP</div>
        <h1>Unlock Premium.</h1>
        <p className="hero-copy">One payment. Permanent Premium access for this Pi account.</p>
        <div className="premium-grid">
          <article className="panel premium-card">
            <div className="panel-kicker">PREMIUM · ONE-TIME</div>
            <div className="premium-price">$5 <span>maximum total</span></div>
            <p className="premium-description">The Pi amount is calculated from the live PI/USD market price. The checkout includes the estimated 0.01 Pi network fee and is rounded down to stay within the cap.</p>
            <ul className="premium-benefits">
              <li>Enhanced Proof Passport</li>
              <li>Detailed evidence report</li>
              <li>Expanded evidence storage</li>
              <li>Account-wide access after verified payment</li>
            </ul>
            {quote?.success && !premium && <div className="premium-quote">
              <div><span>Pi market price</span><strong>$\{Number(quote.piUsdPrice).toFixed(6)} / PI</strong></div>
              <div><span>Premium payment</span><strong>\{Number(quote.amountPi).toFixed(7)} π</strong></div>
              <div><span>Estimated network fee</span><strong>\{Number(quote.networkFeePi).toFixed(2)} π</strong></div>
              <div className="premium-total"><span>Total wallet debit (estimated)</span><strong>\{Number(quote.totalPi).toFixed(7)} π · $\{Number(quote.totalUsd).toFixed(4)}</strong></div>
              <small>Quote expires in 60 seconds. Price source: CoinGecko. Price updated: \{quote.priceUpdatedAt ? new Date(quote.priceUpdatedAt).toLocaleTimeString() : "—"}.</small>
            </div>}
            {quote?.testnet && <p className="form-notice">TESTNET: This is a test payment using Pi Testnet. Test Pi has no guaranteed monetary value. Do not treat this as a real $5 purchase.</p>}
            {premium ? <div className="review-success">PREMIUM ACTIVE · This Pi account has lifetime access.</div> : <button className="submit-button premium-cta" onClick={connectAndCheck} disabled={busy}>{busy ? "CONNECTING TO PI…" : "CONNECT PI & UNLOCK PREMIUM"}</button>}
            {error && <p className="error" role="alert">{error}</p>}
            {message && <p className="form-help" aria-live="polite">{message}</p>}
          </article>
          <aside className="panel premium-side">
            <div className="panel-kicker">PAYMENT INTEGRITY</div>
            <h2>Verified before access.</h2>
            <p>PROOFGRID checks the Pi payment against the signed-in Pi UID, order, exact Pi amount, network, and blockchain transaction.</p>
            <p>Premium does not guarantee verification, change reviewer decisions, or influence independent consensus. Basic proof submissions remain free.</p>
            <p className="form-help">Pi's server-side approval and completion are required. Access is activated only after Pi reports the transaction as verified and developer-completed.</p>
          </aside>
        </div>
      </section>
      <footer className="footer"><span>PROOFGRID · EVIDENCE FIRST</span><span>ONE-TIME ACCOUNT ENTITLEMENT</span></footer>
    </main>
  );
}
