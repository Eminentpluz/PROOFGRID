"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import EvidenceUpload from "@/components/EvidenceUpload";

type SubmissionResult = {
  success: boolean;
  proof?: { id: string; status: string; createdAt: string };
  notice?: string;
  error?: string;
};

const categories = [
  { value: "INFRASTRUCTURE", label: "Infrastructure" },
  { value: "ESSENTIAL_SERVICES", label: "Essential services" },
  { value: "LOCAL_COMMERCE", label: "Local commerce" },
  { value: "PUBLIC_PROJECTS", label: "Public projects" },
] as const;

export default function SubmitProofPage() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<SubmissionResult | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setResult(null);

    const formElement = event.currentTarget;
    try {
      if (!window.Pi) throw new Error("Open PROOFGRID inside Pi Browser or Pi Sandbox to sign in.");
      const auth = await window.Pi.authenticate(["username"], () => undefined);
      const form = new FormData(formElement);
      const payload = {
        accessToken: auth.accessToken,
        title: String(form.get("title") ?? ""),
        description: String(form.get("description") ?? ""),
        category: String(form.get("category") ?? ""),
        location: String(form.get("location") ?? ""),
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
      setResult(data);
      formElement.reset();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Submission failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="shell">
      <header className="topbar">
        <Link className="brand" href="/"><span className="brand-mark">P</span><span>PROOFGRID</span></Link>
        <span className="network-pill"><i className="dot" /> PI TESTNET</span>
      </header>
      <section className="form-wrap">
        <Link className="back-link" href="/">← Back to overview</Link>
        <div className="eyebrow">CONTRIBUTE TO THE PROOF NETWORK</div>
        <h1>Submit a proof.</h1>
        <p className="hero-copy">Describe one specific, observable real-world claim. Pi identity is verified on the server before the claim is saved.</p>
        <div className="form-notice">STAGING ONLY · TEST PI · Do not submit private, sensitive, or personally identifying information.</div>

        <form className="proof-form panel" onSubmit={handleSubmit}>
          <label>Claim title<input name="title" minLength={5} maxLength={160} required placeholder="e.g. Road access is blocked by flooding" /></label>
          <label>Category<select name="category" required defaultValue="INFRASTRUCTURE">{categories.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}</select></label>
          <label>What exactly did you observe?<textarea name="description" minLength={20} maxLength={5000} required rows={5} placeholder="State the claim clearly. Include observable details and avoid assumptions." /></label>
          <label>Location<input name="location" minLength={3} maxLength={240} required placeholder="Area, city, or public landmark" /></label>
          <label>When was it observed?<input name="observedAt" type="datetime-local" required /></label>
          <label>Supporting evidence notes<textarea name="evidenceNotes" minLength={10} maxLength={1500} required rows={3} placeholder="Describe the photo, video, document, or other evidence you intend to attach." /></label>
          <p className="form-help">After the claim is registered, you can attach supporting files through the private Evidence Vault. Uploads require Pi sign-in and configured storage.</p>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="submit-button" type="submit" disabled={busy}>{busy ? "VERIFYING & SAVING..." : "VERIFY WITH PI & SUBMIT CLAIM"}</button>
        </form>

        {result?.proof && <section className="result-panel panel" aria-live="polite">
          <div className="eyebrow">CLAIM REGISTERED</div>
          <h2>Submission received.</h2>
          <p>Proof ID</p><code>{result.proof.id}</code>
          <p>Status: <strong>{result.proof.status}</strong></p>
          <p className="form-help">{result.notice}</p>
          <EvidenceUpload proofId={result.proof.id} />
        </section>}
      </section>
      <footer className="footer"><span>PROOFGRID · EVIDENCE FIRST</span><span>PI STAGING / TESTNET</span></footer>
    </main>
  );
}
