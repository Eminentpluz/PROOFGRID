"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Props = { proofId: string; accessToken: string; initialFile?: File };
const MAX_BYTES = 20 * 1024 * 1024;
const ACCEPTED = ["image/jpeg", "image/png", "image/webp", "video/mp4", "video/quicktime", "application/pdf"];

async function sha256(file: File) {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export default function EvidenceUpload({ proofId, accessToken, initialFile }: Props) {
  const [file, setFile] = useState<File | null>(initialFile ?? null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const autoUploadStarted = useRef(false);

  const upload = useCallback(async () => {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (!ACCEPTED.includes(file.type)) throw new Error("Choose a JPEG, PNG, WebP, MP4, MOV, or PDF file.");
      if (file.size < 1 || file.size > MAX_BYTES) throw new Error("File must be 20 MB or smaller.");

      const digest = await sha256(file);
      const init = await fetch("/api/evidence/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accessToken,
          proofId,
          fileName: file.name,
          mediaType: file.type,
          byteSize: file.size,
          sha256: digest,
        }),
      });
      const initialized = await init.json();
      if (!init.ok || !initialized.success) {
        throw new Error(initialized.error || "Could not prepare secure upload.");
      }

      // The server returns the same evidence ID for a repeated file fingerprint.
      // An already verified file is complete; never create another upload for it.
      if (initialized.alreadyAvailable || initialized.evidence?.status === "AVAILABLE") {
        setMessage("This evidence file is already uploaded and verified.");
        setFile(null);
        return;
      }

      const uploadBody = new FormData();
      uploadBody.append("accessToken", accessToken);
      uploadBody.append("file", file, file.name);
      const put = await fetch("/api/evidence/" + initialized.evidence.id + "/upload", {
        method: "POST",
        body: uploadBody,
      });
      const uploaded = await put.json();
      if (!put.ok || !uploaded.success) {
        throw new Error(uploaded.error || "Private storage rejected the upload.");
      }

      const complete = await fetch("/api/evidence/" + initialized.evidence.id + "/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessToken }),
      });
      const verified = await complete.json();
      if (!complete.ok || !verified.success) {
        throw new Error(verified.error || "Upload integrity check failed.");
      }

      setMessage("Evidence uploaded and verified successfully.");
      setFile(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Evidence upload failed.");
    } finally {
      setBusy(false);
    }
  }, [file, busy, proofId, accessToken]);

  useEffect(() => {
    if (initialFile && file && !autoUploadStarted.current) {
      autoUploadStarted.current = true;
      void upload();
    }
  }, [initialFile, file, upload]);

  return (
    <section className="panel" style={{ marginTop: 20, padding: 20 }}>
      <div className="eyebrow">EVIDENCE VAULT</div>
      <h3>Attach supporting evidence</h3>
      <p className="form-help">Private upload · server-side transfer · SHA-256 integrity check · Maximum 20 MB</p>
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,application/pdf"
        onChange={(event) => {
          setFile(event.target.files?.[0] ?? null);
          autoUploadStarted.current = false;
          setMessage("");
          setError("");
        }}
      />
      {file && <p className="form-help">{file.name} · {(file.size / 1024 / 1024).toFixed(2)} MB</p>}
      {busy && <p className="form-help" role="status">Uploading and verifying your selected file…</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="form-help" role="status">{message}</p>}
      <p className="form-help">If an upload fails, retrying the same file reuses its original evidence record.</p>
      <button className="submit-button" type="button" disabled={!file || busy} onClick={() => void upload()}>
        {busy ? "UPLOADING & VERIFYING..." : "RETRY / UPLOAD EVIDENCE"}
      </button>
    </section>
  );
}
