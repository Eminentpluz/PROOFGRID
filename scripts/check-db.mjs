import pg from "pg";

const { Pool } = pg;
const requiredTables = [
  "users",
  "proof_requests",
  "evidence",
  "verification_assignments",
  "verification_submissions",
  "ai_analyses",
  "proof_records",
  "proof_revisions",
  "disputes",
  "reputation_events",
  "reward_records",
  "api_keys",
  "api_usage",
];

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is missing.");
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 1,
  connectionTimeoutMillis: 5000,
  ssl: process.env.DATABASE_SSL === "true"
    ? { rejectUnauthorized: false }
    : undefined,
});

try {
  const result = await pool.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = $1 AND table_name = ANY($2::text[])",
    ["public", requiredTables],
  );
  const found = new Set(result.rows.map((row) => row.table_name));
  const missing = requiredTables.filter((table) => !found.has(table));

  console.log(`Database reachable. Tables found: ${found.size}/${requiredTables.length}`);
  for (const table of requiredTables) {
    console.log(`${found.has(table) ? "OK" : "MISSING"}  ${table}`);
  }

  if (missing.length > 0) {
    console.error("Some PROOFGRID tables are missing. Review database/schema.sql before proceeding.");
    process.exitCode = 1;
  } else {
    console.log("PROOFGRID database schema check passed.");
  }
} catch (error) {
  console.error("Database schema check failed:", error instanceof Error ? error.message : "Unknown error");
  process.exitCode = 1;
} finally {
  await pool.end();
}
