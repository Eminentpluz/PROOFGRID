import { createHash, randomUUID } from "node:crypto";
import { S3Client, PutObjectCommand, HeadObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const MAX_BYTES = 20 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "video/mp4", "video/quicktime", "application/pdf"]);

export function validateEvidence(input: { mediaType: string; byteSize: number; sha256: string }) {
  if (!ALLOWED_TYPES.has(input.mediaType)) throw new Error("Unsupported evidence file type.");
  if (!Number.isInteger(input.byteSize) || input.byteSize < 1 || input.byteSize > MAX_BYTES) throw new Error("Evidence must be between 1 byte and 20 MB.");
  if (!/^[a-f0-9]{64}$/i.test(input.sha256)) throw new Error("A valid SHA-256 fingerprint is required.");
}
function config() {
  const { OBJECT_STORAGE_ENDPOINT, OBJECT_STORAGE_BUCKET, OBJECT_STORAGE_ACCESS_KEY, OBJECT_STORAGE_SECRET_KEY } = process.env;
  if (!OBJECT_STORAGE_ENDPOINT || !OBJECT_STORAGE_BUCKET || !OBJECT_STORAGE_ACCESS_KEY || !OBJECT_STORAGE_SECRET_KEY) throw new Error("Private object storage is not configured.");
  return { endpoint: OBJECT_STORAGE_ENDPOINT, bucket: OBJECT_STORAGE_BUCKET, accessKeyId: OBJECT_STORAGE_ACCESS_KEY, secretAccessKey: OBJECT_STORAGE_SECRET_KEY };
}
function client() {
  const c = config();
  return new S3Client({ region: process.env.OBJECT_STORAGE_REGION || "auto", endpoint: c.endpoint, forcePathStyle: process.env.OBJECT_STORAGE_FORCE_PATH_STYLE === "true", credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey } });
}
export async function createEvidenceUpload(input: { proofId: string; mediaType: string; byteSize: number; sha256: string }) {
  validateEvidence(input);
  config();
  const key = "evidence/" + input.proofId + "/" + randomUUID();
  return { key };
}
export async function createEvidenceDownload(key: string) {
  const c = config();
  const command = new GetObjectCommand({ Bucket: c.bucket, Key: key });
  return { url: await getSignedUrl(client(), command, { expiresIn: 300 }), expiresIn: 300 };
}

export async function storeEvidenceObject(input: { key: string; proofId: string; mediaType: string; byteSize: number; sha256: string; body: Buffer }) {
  const c = config();
  await client().send(new PutObjectCommand({
    Bucket: c.bucket,
    Key: input.key,
    Body: input.body,
    ContentType: input.mediaType,
    ContentLength: input.byteSize,
    Metadata: { "proof-id": input.proofId, "expected-sha256": input.sha256.toLowerCase() },
  }));
}

/**
 * Verify the actual stored bytes rather than relying on the optional S3
 * ChecksumSHA256 response field. Several S3-compatible providers omit that
 * field from HeadObject even when the upload succeeded.
 */
export async function deleteEvidenceObject(key: string) {
  const c = config();
  await client().send(new DeleteObjectCommand({ Bucket: c.bucket, Key: key }));
}

/**
 * Verify the actual stored bytes rather than relying on the optional S3
 * ChecksumSHA256 response field. Several S3-compatible providers omit that
 * field from HeadObject even when the upload succeeded.
 */
export async function inspectStoredEvidence(key: string) {
  const c = config();
  const s3 = client();
  const head = await s3.send(new HeadObjectCommand({ Bucket: c.bucket, Key: key }));
  const object = await s3.send(new GetObjectCommand({ Bucket: c.bucket, Key: key }));
  if (!object.Body) throw new Error("Stored evidence object has no readable body.");
  const bytes = await object.Body.transformToByteArray();
  return {
    byteSize: head.ContentLength,
    mediaType: head.ContentType,
    sha256: createHash("sha256").update(bytes).digest("base64"),
  };
}
