import { Pool } from "pg";

const globalForDb = globalThis as typeof globalThis & { proofgridPool?: Pool };

export function getDbPool(): Pool {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not configured.");
  }

  if (!globalForDb.proofgridPool) {
    globalForDb.proofgridPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined,
    });
  }

  return globalForDb.proofgridPool;
}
