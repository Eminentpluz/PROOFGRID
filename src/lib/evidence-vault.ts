import { randomUUID } from "node:crypto";
import { S3Client, PutObjectCommand, HeadObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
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
  const c = config();
  const key = "evidence/" + input.proofId + "/" + randomUUID();
  const checksum = Buffer.from(input.sha256, "hex").toString("base64");
  const command = new PutObjectCommand({ Bucket: c.bucket, Key: key, ContentType: input.mediaType, ContentLength: input.byteSize, ChecksumSHA256: checksum, Metadata: { "proof-id": input.proofId } });
  const uploadUrl = await getSignedUrl(client(), command, { expiresIn: 300, unhoistableHeaders: new Set(["x-amz-checksum-sha256"]) });
  return { key, uploadUrl, requiredHeaders: { "Content-Type": input.mediaType, "x-amz-checksum-sha256": checksum }, expiresIn: 300 };
}
export async function createEvidenceDownload(key: string) {\n  const c = config();\n  const command = new GetObjectCommand({ Bucket: c.bucket, Key: key });\n  return { url: await getSignedUrl(client(), command, { expiresIn: 300 }), expiresIn: 300 };\n}\n\nexport async function inspectStoredEvidence(key: string) {
  const c = config();
  const result = await client().send(new HeadObjectCommand({ Bucket: c.bucket, Key: key, ChecksumMode: "ENABLED" }));
  return { byteSize: result.ContentLength, mediaType: result.ContentType, sha256: result.ChecksumSHA256 };
}
