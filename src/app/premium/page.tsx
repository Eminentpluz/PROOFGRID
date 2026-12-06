"use client";

import { useState } from "react";
import Link from "next/link";
import { initializePiSDK } from "@/lib/pi-client";

type Quote = {
  success: boolean;
  alreadyPremium?: boolean;
  orderId?: string;
  amountPi?: number;
  networkFeePi?: number;
  totalPi?: number;
  totalUsd?: number;
  piUsdPrice?: number;
  priceUpdatedAt?: string;
  quoteExpiresAt?: string;
  network?: string;
  testnet?: boolean;
};
type ApiData = { success: boolean; error?: string; [key: string]: unknown };

export default function PremiumPage() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [premium, setPremium] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [accessToken, setAccessToken] = useState("");

  async function api(path: string, token: string, payload?: Record<string, unknown>): Promise<ApiData> {
    const response = await fetch(path, {
      method: payload ? "POST" : "GET",
      headers: { Authorization: "Bearer " + token, ...(payload ? { "Content-Type": "application/json" } : {}) },
      body: payload ? JSON.stringify(payload) : undefined,
      cache: "no-store",
    });
    const data = await response.json() as ApiData;
    if (!response.ok || !data.success) throw new Error(data.error ?? "Request failed.");
    return data;
  }

  async function connectAndGetQuote() {
    let stage = "Loading Pi SDK";
    setBusy(true); setError(""); setMessage(""); setQuote(null);
    try {
      const pi = await initializePiSDK();
      stage = "Authenticating Pi account";
      let token = "";
      const incompletePayments: PiPaymentDTO[] = [];
      const auth = await pi.authenticate(["username", "payments"], (payment) => {
        incompletePayments.push(payment);
        const identifier = payment.identifier ?? payment.id;
        if (identifier && token) {
          void api("/api/premium/recover", token, { paymentId: identifier, txid: payment.transaction?.txid })
            .then(() => { setPremium(true); setMessage("Your interrupted payment has been recovered. Premium is active."); })
            .catch((cause) => setError(cause instanceof Error ? cause.message : "Payment recovery failed."));
        }
      });
      token = auth.accessToken;
      setAccessToken(token);
      stage = "Checking Premium account status";
      const status = await api("/api/premium/status", token);
      if (status.premium) { setPremium(true); setMessage("Premium is already active on this Pi account."); return; }

      if (incompletePayments.length > 0) {
        const incomplete = incompletePayments[0];
        const identifier = incomplete.identifier ?? incomplete.id;
        if (identifier) {
          const recovered = await api("/api/premium/recover", token, { paymentId: identifier, txid: incomplete.transaction?.txid });
          if (recovered.premium) { setPremium(true); setMessage("Your interrupted payment has been recovered. Premium is active."); return; }
        }
      }

      stage = "Creating Premium price quote";
      const nextQuote = await api("/api/premium/quote", token, {}) as Quote;
      if (nextQuote.alreadyPremium) { setPremium(true); setMessage("Premium is already active on this Pi account."); return; }
      if (!nextQuote.orderId || !nextQuote.quoteExpiresAt) throw new Error("A valid Pi price quote could not be created.");
      setQuote(nextQuote);
      setMessage("Review the exact Pi amount and estimated network fee below. Payment will not start until you confirm.");
    } catch (cause) {
      setError(`${stage}: ${cause instanceof Error ? cause.message : "Could not connect to Pi."}`);
    } finally { setBusy(false); }
  }

  async function payWithPi() {
    let stage = "Validating Premium quote";
    if (!quote?.orderId || !quote.quoteExpiresAt || !accessToken) {
      setError("Connect your Pi account and request a fresh quote first."); return;
    }
    const expiry = Date.parse(quote.quoteExpiresAt);
    const amount = Number(quote.amountPi);
    if (!Number.isFinite(expiry)) {
      setError("The quote expiry is invalid. Refresh the Pi price quote."); return;
    }
    if (Date.now() > expiry) {
      setError("This quote expired. Refresh the quote before paying."); return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("The quoted Pi payment amount is invalid. Refresh the quote."); return;
    }

    setBusy(true); setError(""); setMessage("Opening Pi Wallet. Review and approve the payment in your wallet.");
    try {
      stage = "Initializing Pi SDK for payment";
      const pi = await initializePiSDK();
      stage = "Opening Pi Wallet payment request";
      pi.createPayment({
        amount,
        memo: "PROOFGRID Premium lifetime",
        metadata: { orderId: quote.orderId, product: "premium_lifetime" },
      }, {
        onReadyForServerApproval: async (paymentId) => {
          try {
            await api("/api/premium/approve", accessToken, { paymentId, orderId: quote.orderId });
            setMessage("Payment approved by PROOFGRID. Complete the transaction in Pi Wallet.");
          } catch (cause) {
            console.error("[premium-payment] Server approval failed:", cause);
            setBusy(false);
            setError("Server-side payment approval: " + (cause instanceof Error ? cause.message : String(cause)));
          }
        },
        onReadyForServerCompletion: async (paymentId, txid) => {
          try {
            await api("/api/premium/complete", accessToken, { paymentId, orderId: quote.orderId, txid });
            setPremium(true);
            setMessage("Payment verified. PROOFGRID Premium is now active on this Pi account.");
          } catch (cause) {
            console.error("[premium-payment] Completion failed:", cause);
            setError("Blockchain payment completion: " + (cause instanceof Error ? cause.message : String(cause)));
          } finally { setBusy(false); }
        },
        onCancel: () => { setBusy(false); setMessage("Payment cancelled. No Premium access was granted."); },
        onError: (cause) => {
          console.error("[premium-payment] Pi SDK payment error:", cause);
          setBusy(false);
          setError("Pi Wallet payment: " + (cause instanceof Error ? cause.name + ": " + cause.message : String(cause)));
        },
      });
    } catch (cause) {
      console.error("[premium-payment] " + stage + " failed:", cause);
      setBusy(false);
      setError(stage + ": " + (cause instanceof Error ? cause.name + ": " + cause.message : String(cause)));
    }
  }

  const quoteExpired = Boolean(quote?.quoteExpiresAt && Date.now() > new Date(quote.quoteExpiresAt).getTime());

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
            <p className="premium-description">The Pi amount is calculated from the live PI/USD market price. The estimated 0.01 Pi network fee is included in the $5 cap, and the payment amount is rounded down.</p>
            <ul className="premium-benefits">
              <li>Enhanced Proof Passport</li>
              <li>Detailed evidence report</li>
              <li>Expanded evidence storage</li>
              <li>Account-wide access after verified payment</li>
            </ul>
            {quote && !premium && <div className="premium-quote">
              <div><span>Pi market price</span><strong>{"$" + Number(quote.piUsdPrice).toFixed(6) + " / PI"}</strong></div>
              <div><span>Premium payment</span><strong>{Number(quote.amountPi).toFixed(7)} π</strong></div>
              <div><span>Estimated network fee</span><strong>{Number(quote.networkFeePi).toFixed(2)} π</strong></div>
              <div className="premium-total"><span>Total wallet debit (estimated)</span><strong>{Number(quote.totalPi).toFixed(7)} π · {"$" + Number(quote.totalUsd).toFixed(4)}</strong></div>
              <small>Quote valid for 60 seconds. Price source: CoinGecko. Updated: {quote.priceUpdatedAt ? new Date(quote.priceUpdatedAt).toLocaleTimeString() : "—"}.</small>
            </div>}
            {quote?.testnet && <p className="form-notice">TESTNET: This is a test payment using Pi Testnet. Test Pi has no guaranteed monetary value. Do not treat this as a real $5 purchase.</p>}
            {premium ? <div className="review-success">PREMIUM ACTIVE · This Pi account has lifetime access.</div> : <>
              <button className="submit-button premium-cta" onClick={connectAndGetQuote} disabled={busy}>{busy ? "CONNECTING TO PI…" : quote ? "REFRESH PI PRICE QUOTE" : "CONNECT PI & CONTINUE TO PAYMENT"}</button>
              {quote && <button className="submit-button premium-cta" onClick={payWithPi} disabled={busy || quoteExpired}>{busy ? "WAITING FOR PI WALLET…" : quoteExpired ? "QUOTE EXPIRED · REFRESH" : "PAY WITH PI WALLET · " + Number(quote.totalPi).toFixed(7) + " π"}</button>}
            </>}
            {error && <p className="error" role="alert">{error}</p>}
            {message && <p className="form-help" aria-live="polite">{message}</p>}
          </article>
          <aside className="panel premium-side">
            <div className="panel-kicker">PAYMENT INTEGRITY</div>
            <h2>Verified before access.</h2>
            <p>PROOFGRID checks the Pi payment against the signed-in Pi UID, order, exact Pi amount, network, and blockchain transaction.</p>
            <p>Premium does not guarantee verification, change reviewer decisions, or influence independent consensus. Basic proof submissions remain free.</p>
            <p className="form-help">Pi’s server-side approval and completion are required. Access is activated only after Pi reports the transaction as verified and developer-completed.</p>
          </aside>
        </div>
      </section>
      <footer className="footer"><span>PROOFGRID · EVIDENCE FIRST</span><span>ONE-TIME ACCOUNT ENTITLEMENT</span></footer>
    </main>
  );
}
