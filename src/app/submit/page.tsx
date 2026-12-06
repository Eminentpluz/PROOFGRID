"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import EvidenceUpload from "@/components/EvidenceUpload";
import { initializePiSDK } from "@/lib/pi-client";
import { PROOF_CATEGORIES } from "@/lib/proof-categories";
import SubmitterNotificationBell from "@/components/SubmitterNotificationBell";

type SubmissionResult = {
  success: boolean;
  proof?: { id: string; status: string; createdAt: string };
  notice?: string;
  error?: string;
};

export default function SubmitProofPage() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<SubmissionResult | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>(PROOF_CATEGORIES[0].value);
  const [customCategory, setCustomCategory] = useState("");
  const [selectedEvidenceFile, setSelectedEvidenceFile] = useState<File | null>(null);
  const [accessToken, setAccessToken] = useState("");
  const [isMainnet, setIsMainnet] = useState<boolean | null>(null);

  useEffect(() => {
    setIsMainnet(window.location.hostname === "proofgrid-mainnet.vercel.app");
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setResult(null);

    const formElement = event.currentTarget;
    try {
      const category = selectedCategory === "CUSTOM" ? customCategory.trim() : selectedCategory;
      if (selectedCategory === "CUSTOM" && category.length < 2) {
        throw new Error("Enter a custom Web3 category with at least 2 characters.");
      }

      const pi = await initializePiSDK();
      const auth = await pi.authenticate(["username"], () => undefined);
      const form = new FormData(formElement);
      const payload = {
        accessToken: auth.accessToken,
        title: String(form.get("title") ?? ""),
        description: String(form.get("description") ?? ""),
        category,
        location: String(form.get("location") ?? ""),
        sourceUrl: String(form.get("sourceUrl") ?? "").trim(),
        observedAt: new Date(String(form.get("observedAt") ?? "")).toISOString(),
        evidenceNotes: String(form.get("evidenceNotes") ?? ""),
      };

      const response = await fetch("/api/proofs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json() as SubmissionResult;
      if (!response.ok || !data.success) throw new Error(data.error ?? "Submission failed.");
      setAccessToken(auth.accessToken);
      setResult(data);
      formElement.reset();
      setSelectedCategory(PROOF_CATEGORIES[0].value);
      setCustomCategory("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Submission failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="shell">
      <header className="topbar">
        <Link className="brand" href="/"><img className="brand-mark" src="/proofgrid-mark.svg" alt="" /><span>PROOFGRID</span></Link>
        <div className="library-top-actions"><span className="network-pill"><i className="dot" /> PI {isMainnet === null ? "NETWORK" : isMainnet ? "MAINNET" : "TESTNET"}</span>{accessToken && <SubmitterNotificationBell token={accessToken} />}<Link className="login-button library-submit-link" href="/my-submissions">MY SUBMISSIONS</Link></div>
      </header>
      <section className="form-wrap">
        <Link className="back-link" href="/">← Back to overview</Link>
        <div className="eyebrow">CONTRIBUTE TO THE PROOF NETWORK</div>
        <h1>Submit a proof.</h1>
        <p className="hero-copy">Document a specific, observable Web3 claim. Pi identity is verified on the server before the claim is saved.</p>
        <div className="form-notice">{isMainnet === null ? "PI NETWORK · Confirm you are using the network selected for this app. Do not submit private keys, seed phrases, passwords or personally identifying information." : isMainnet ? "PI MAINNET · Use your Pi Mainnet account. Do not submit private keys, seed phrases, passwords or personally identifying information." : "PI TESTNET · Test environment. Do not submit private keys, seed phrases, passwords or personally identifying information."}</div>

        <form className="proof-form panel" onSubmit={handleSubmit}>
          <label>Claim title<input name="title" minLength={5} maxLength={160} required placeholder="e.g. A protocol upgrade is live on the stated network" /></label>
          <label>Web3 category
            <select name="category" required value={selectedCategory} onChange={(event) => setSelectedCategory(event.target.value)}>
              {PROOF_CATEGORIES.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}
              <option value="CUSTOM">Other / enter a custom category</option>
            </select>
          </label>
          {selectedCategory === "CUSTOM" && <label>Custom category<input name="customCategory" value={customCategory} onChange={(event) => setCustomCategory(event.target.value)} minLength={2} maxLength={80} required placeholder="e.g. Restaking, DePIN, account abstraction" /><span className="form-help">Use a short category name. It will be saved and shown to reviewers as entered.</span></label>}
          <label>What exactly did you observe?<textarea name="description" minLength={20} maxLength={5000} required rows={5} placeholder="State the claim clearly. Include the chain, protocol, contract or transaction reference where relevant. Avoid assumptions." /></label>
          <label>Network, chain or ecosystem<input name="location" minLength={3} maxLength={240} required placeholder="e.g. Pi Testnet, Ethereum, Solana, BNB Chain" /></label>
          <label>Source / explorer link (optional)<input name="sourceUrl" type="url" maxLength={2048} placeholder="https://… (block explorer, official announcement, source)" /><span className="form-help">Add the exact page reviewers should open to verify this claim. Use a public https:// or http:// link.</span></label>
          <label>When was it observed?<input name="observedAt" type="datetime-local" required /></label>
          <label>Supporting evidence notes<textarea name="evidenceNotes" minLength={10} maxLength={1500} required rows={3} placeholder="Describe the explorer link, transaction hash, contract, screenshot, document or other evidence you intend to attach." /></label>
          <label>Attach evidence file (optional)
            <input name="evidenceFile" type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,application/pdf" onChange={(event) => setSelectedEvidenceFile(event.target.files?.[0] ?? null)} />
            <span className="form-help">Images, videos or PDF · Maximum 4 MB on the current hosting plan. The file will be uploaded securely after your claim is registered.</span>
          </label>
          {selectedEvidenceFile && <p className="form-help">Selected: {selectedEvidenceFile.name} · {(selectedEvidenceFile.size / 1024 / 1024).toFixed(2)} MB</p>}
          <p className="form-help">Never upload seed phrases, private keys, passwords or personal identity documents.</p>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="submit-button" type="submit" disabled={busy}>{busy ? "VERIFYING & SAVING..." : "VERIFY WITH PI & SUBMIT CLAIM"}</button>
        </form>

        {result?.proof && <section className="result-panel panel" aria-live="polite">
          <div className="eyebrow">CLAIM REGISTERED</div>
          <h2>Submission received.</h2>
          <p>Proof ID</p><code>{result.proof.id}</code>
          <p>Status: <strong>{result.proof.status}</strong></p>
          <p className="form-help">{result.notice}</p>
          <Link className="login-button" href="/my-submissions">OPEN MY SUBMISSIONS ↗</Link>
          <EvidenceUpload proofId={result.proof.id} accessToken={accessToken} initialFile={selectedEvidenceFile ?? undefined} />
        </section>}
      </section>
      <footer className="footer"><span>PROOFGRID · EVIDENCE FIRST</span><span>{isMainnet === null ? "PI NETWORK" : isMainnet ? "PI MAINNET" : "PI STAGING / TESTNET"}</span></footer>
    </main>
  );
}
