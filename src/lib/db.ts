import { Pool } from "pg";

const globalForDb = globalThis as typeof globalThis & { proofgridPool?: Pool };

export function getDbPool(): Pool {
  const isPreview = process.env.VERCEL_ENV === "preview";
  const connectionString = isPreview
    ? process.env.PREVIEW_DATABASE_URL
    : process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error(
      isPreview
        ? "PREVIEW_DATABASE_URL is not configured for this Preview deployment."
        : "DATABASE_URL is not configured.",
    );
  }

  if (!globalForDb.proofgridPool) {
    globalForDb.proofgridPool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      ssl:
        process.env.DATABASE_SSL === "true" || isPreview
          ? { rejectUnauthorized: false }
          : undefined,
    });
  }

  return globalForDb.proofgridPool;
}
