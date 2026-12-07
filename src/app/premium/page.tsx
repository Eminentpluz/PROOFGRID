"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { initializePiSDK } from "@/lib/pi-client";

type Quote = {
  success: boolean; alreadyPremium?: boolean; orderId?: string; amountPi?: number;
  totalPi?: number; totalUsd?: number; piUsdPrice?: number; network?: string; error?: string;
};
type PiAuth = { accessToken: string; user: { uid: string; username: string } };
type IncompletePayment = { identifier?: string; id?: string; transaction?: { txid?: string } | null };

export default function PremiumPage() {
  const [health, setHealth] = useState<{ success: boolean; piNetwork?: string; piApiConfigured?: boolean } | null>(null);
  const [auth, setAuth] = useState<PiAuth | null>(null);
  const [premium, setPremium] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/premium/health", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => setHealth(data))
      .catch(() => setHealth({ success: false }));
  }, []);

  async function recover(token: string, payment: IncompletePayment) {
    const paymentId = payment.identifier || payment.id;
    if (!paymentId || !token) return;
    const response = await fetch("/api/premium/recover", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ paymentId, txid: payment.transaction?.txid }),
    });
    const data = await response.json();
    if (data.premium) {
      setPremium(true);
      setMessage("Your previous Pi payment is verified. Premium is active.");
    } else if (data.pending) {
      setMessage("Your previous payment is still processing and can be recovered.");
    } else if (!response.ok) {
      setError(data.error || "The previous payment could not be recovered yet.");
    }
  }

  async function connect() {
    setBusy(true); setError(""); setMessage("");
    try {
      const pi = await initializePiSDK();
      let incompletePayment: IncompletePayment | null = null;
      const result = await pi.authenticate(["username", "payments"], (payment) => {
        incompletePayment = payment;
      });
      setAuth(result);
      if (incompletePayment) void recover(result.accessToken, incompletePayment);
      const status = await fetch("/api/premium/status", {
        headers: { Authorization: "Bearer " + result.accessToken }, cache: "no-store",
      });
      const data = await status.json();
      if (!status.ok || !data.success) throw new Error(data.error || "Premium status could not be checked.");
      setPremium(Boolean(data.premium));
      setMessage("Connected as @" + result.user.username + ".");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Pi sign-in failed.");
    } finally { setBusy(false); }
  }

  async function checkout() {
    if (!auth) { await connect(); return; }
    setBusy(true); setError(""); setMessage("");
    try {
      const quoteResponse = await fetch("/api/premium/quote", {
        method: "POST", headers: { Authorization: "Bearer " + auth.accessToken },
      });
      const quote = await quoteResponse.json() as Quote;
      if (!quoteResponse.ok || !quote.success) throw new Error(quote.error || "Could not create a Pi quote.");
      if (quote.alreadyPremium) { setPremium(true); return; }
      if (!quote.orderId || typeof quote.amountPi !== "number") throw new Error("The payment quote is incomplete.");

      setMessage("Quote ready: " + quote.amountPi.toFixed(7) + " Pi for PROOFGRID Premium. Confirm in your Pi wallet.");
      const pi = await initializePiSDK();
      await new Promise<void>((resolve, reject) => {
        pi.createPayment({
          amount: quote.amountPi!,
          memo: "PROOFGRID Premium lifetime",
          metadata: { orderId: quote.orderId, product: "premium_lifetime" },
        }, {
          onReadyForServerApproval: async (paymentId) => {
            try {
              const response = await fetch("/api/premium/approve", {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: "Bearer " + auth.accessToken },
                body: JSON.stringify({ paymentId, orderId: quote.orderId }),
              });
              const data = await response.json();
              if (!response.ok || !data.success) throw new Error(data.error || "Pi payment approval failed.");
              setMessage("Payment approved. Waiting for Pi blockchain confirmation…");
            } catch (cause) { reject(cause); }
          },
          onReadyForServerCompletion: async (paymentId, txid) => {
            try {
              const response = await fetch("/api/premium/complete", {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: "Bearer " + auth.accessToken },
                body: JSON.stringify({ paymentId, orderId: quote.orderId, txid }),
              });
              const data = await response.json();
              if (!response.ok || !data.success || !data.premium) throw new Error(data.error || "Pi has not confirmed completion.");
              setPremium(true);
              setMessage("Payment verified. Premium is now active.");
              resolve();
            } catch (cause) { reject(cause); }
          },
          onCancel: () => { setMessage("Checkout cancelled. No Premium entitlement was granted."); resolve(); },
          onError: (cause) => reject(cause instanceof Error ? cause : new Error("Pi payment was interrupted. Reconnect to recover it.")),
        });
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Premium checkout failed.");
    } finally { setBusy(false); }
  }

  return (
    <main className="premium-page">
      <style>{".premium-page{min-height:100vh;padding:28px 18px 60px;background:radial-gradient(ellipse at 50% 0%,#291744,#0b0912 55%,#07060d);color:#f7f4ff;font-family:Arial,sans-serif}.premium-wrap{max-width:760px;margin:auto}.premium-head{display:flex;justify-content:space-between;margin:8px 0 64px}.premium-head a{color:#c7b9e8;text-decoration:none}.premium-brand{font-weight:800;letter-spacing:.12em;color:white!important}.premium-brand span{color:#a78bfa}.premium-panel{max-width:590px;margin:auto;padding:clamp(26px,6vw,50px);border:1px solid #ffffff24;border-radius:22px;background:linear-gradient(145deg,#191323,#0e0b16);box-shadow:0 28px 90px #0008}.premium-kicker{color:#b99bff;font-size:11px;font-weight:700;letter-spacing:.18em}.premium-panel h1{font-size:clamp(36px,7vw,52px);line-height:1.04;letter-spacing:-.04em;margin:18px 0}.premium-panel p{color:#b8b1c7;line-height:1.7}.premium-price{display:flex;flex-wrap:wrap;align-items:baseline;column-gap:9px;row-gap:5px;font-size:clamp(32px,8vw,38px);line-height:1.1;font-weight:800;margin:28px 0 6px}.premium-price small{display:block;flex:1 1 100%;font-size:13px;line-height:1.45;color:#aaa0bd;font-weight:400}.premium-benefits{padding:22px 0;margin:20px 0;border-top:1px solid #ffffff18;border-bottom:1px solid #ffffff18;list-style:none}.premium-benefits li{padding:7px 0;color:#ddd6eb;font-size:14px}.premium-benefits b{color:#a78bfa;margin-right:10px}.premium-cta{width:100%;padding:16px;border:0;border-radius:11px;background:linear-gradient(100deg,#8b5cf6,#6d45d6);color:white;font-weight:800;letter-spacing:.06em}.premium-cta:disabled{opacity:.55}.premium-message{padding:12px 14px;border-radius:10px;background:#ffffff0c;color:#d9d1e8;font-size:13px;overflow-wrap:anywhere}.premium-error{color:#ffb9c1;background:#8d24321c}.premium-fine{font-size:11px!important;color:#837a94!important;text-align:center}.premium-network{text-align:center;color:#81788f;font-size:11px;letter-spacing:.1em;margin-top:20px}"} </style>
      <div className="premium-wrap">
        <header className="premium-head">
          <Link className="premium-brand" href="/">PROOF<span>GRID</span></Link>
          <Link href="/">← Back to workspace</Link>
        </header>
        <section className="premium-panel">
          <div className="premium-kicker">PROOFGRID · LIFETIME ACCESS</div>
          <h1>More trust.<br />More capability.</h1>
          <p>Unlock Premium with one Pi payment. No subscription and no recurring charges.</p>
          <div className="premium-price">Up to $0.50 <small>· one-time · paid in Pi</small></div>
          <ul className="premium-benefits">
            <li><b>✓</b> One-time lifetime Premium entitlement</li>
            <li><b>✓</b> Pi-denominated checkout using a fresh price quote</li>
            <li><b>✓</b> Payment verified directly with the Pi Platform API</li>
            <li><b>✓</b> Recoverable checkout if the app closes mid-payment</li>
          </ul>
          {premium ? <div className="premium-message">Premium is active for @{auth?.user.username || "your Pi account"}.</div> :
            <button className="premium-cta" onClick={checkout} disabled={busy || health?.success === false || health?.piApiConfigured === false}>
              {busy ? "PROCESSING…" : auth ? "PAY ONCE WITH PI" : "CONNECT PI TO CONTINUE"}
            </button>}
          {error && <p className="premium-message premium-error" role="alert">{error}</p>}
          {message && <p className="premium-message" role="status">{message}</p>}
          {(health?.success === false || health?.piApiConfigured === false) && <p className="premium-message premium-error">Premium payments are not configured on this deployment yet. The Pi API key and payment database must both be ready.</p> }
          <p className="premium-fine">The PROOFGRID payment amount is capped at $0.50 USD equivalent. The final Pi amount is shown by the Pi wallet before approval. Testnet Pi has no real-world value.</p>
          <div className="premium-network">{health?.piNetwork || "CHECKING PI NETWORK"} · PAYMENT SYSTEM STATUS</div>
        </section>
      </div>
    </main>
  );
}
