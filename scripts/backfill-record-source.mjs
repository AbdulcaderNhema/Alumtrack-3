/**
 * One-time backfill for `alumni_profiles.record_source`.
 *
 * Historical OARCC/Admin imports were stored with `is_claimed = 1`, which made
 * them impossible for the real alumnus to claim. This script runs the same
 * idempotent migration the app uses at runtime:
 *
 *   imported            -> unclaimed OARCC masterlist row (claimable)
 *   alumni_registered   -> self-registered or already claimed (locked)
 *
 * Detection order for every profile whose `record_source` is still NULL:
 *   1. inactive placeholder login account             -> imported
 *   2. `verification_method = 'admin_verified'`       -> imported
 *   3. still using the shared OARCC import password   -> imported
 *   4. everything else                                -> alumni_registered
 *
 * Run with: node --env-file=.env scripts/backfill-record-source.mjs
 */
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("..", import.meta.url));
const createJiti = require("jiti");
const jiti = createJiti(import.meta.url, {
  fsCache: false,
  alias: { "@": `${root}/src` },
});

const { ensureAlumniIdentitySchema } = jiti(`${root}/src/lib/alumni-identity.server.ts`);
const { getPool } = jiti(`${root}/src/lib/db.server.ts`);

try {
  await ensureAlumniIdentitySchema();
  const [rows] = await getPool().query(
    `SELECT record_source, COUNT(*) AS total
       FROM alumni_profiles
      WHERE COALESCE(is_deleted, 0) = 0
      GROUP BY record_source
      ORDER BY record_source`,
  );
  console.log("Record source totals:");
  for (const row of rows) console.log(`  ${row.record_source}: ${row.total}`);
  console.log("record_source backfill complete.");
} catch (error) {
  console.error(
    "record_source backfill failed:",
    error instanceof Error ? error.message : String(error),
  );
  process.exitCode = 1;
} finally {
  await getPool().end();
}
