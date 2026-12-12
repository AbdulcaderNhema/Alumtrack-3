import type { RowDataPacket } from "mysql2/promise";

import { getPool } from "./db.server";
import {
  alumniNameMatches,
  normalizeNamePart,
  normalizeStudentId,
  studentIdMatchKey,
  type AlumniNameParts,
} from "./student-id";

export const IDENTITY_CLAIM_BLOCKED_MESSAGE =
  "This Student ID is already registered to an existing AlumTrack account. If this is your ID, please sign in or contact OARCC to prevent unauthorized identity use.";
export const OARCC_NAME_MISMATCH_MESSAGE =
  "Student ID found in OARCC records, but the name entered does not match our official record.";
export const AUTO_VERIFIED_MESSAGE = "✓ Matched with OARCC Official Record — Eligible for Automatic Verification";

export type AlumniMatchType =
  | "claimed_duplicate"
  | "unclaimed_match"
  | "name_mismatch"
  | "new_alumnus";

export type AlumniMatchResult = {
  matchType: AlumniMatchType;
  message: string;
  /** Internal profile id; never returned by the public real-time endpoint. */
  profileId?: number;
  userId?: number;
  /** Whether `id_no` exists in any OARCC/claimed/unclaimed profile. */
  idExists: boolean;
  nameMatches: boolean;
  claimed: boolean;
  batchYearMatches: boolean;
};

type AlumniMatchRow = RowDataPacket & {
  id: number;
  user_id: number;
  first_name: string | null;
  middle_name: string | null;
  last_name: string | null;
  batch_year: number | string | null;
  is_claimed: number | boolean | null;
  verification_status: string | null;
  user_is_active: number | boolean | null;
  user_email: string | null;
};

let schemaReady: Promise<void> | null = null;

async function addColumnIfMissing(table: string, column: string, definition: string): Promise<void> {
  const pool = getPool();
  const [rows] = await pool.query<Array<RowDataPacket & { COLUMN_NAME: string }>>(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column],
  );
  if (rows.length === 0) await pool.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
}

/** Idempotent runtime migration; safe for existing TiDB/MySQL deployments. */
export function ensureAlumniIdentitySchema(): Promise<void> {
  if (schemaReady) return schemaReady;

  schemaReady = (async () => {
    await addColumnIfMissing("alumni_profiles", "id_no", "VARCHAR(50) NULL");
    await addColumnIfMissing("alumni_profiles", "submitted_id_no", "VARCHAR(50) NULL");
    await addColumnIfMissing("alumni_profiles", "is_claimed", "TINYINT(1) NOT NULL DEFAULT 1");
    await addColumnIfMissing("alumni_profiles", "verification_method", "VARCHAR(50) NULL");
    await addColumnIfMissing("alumni_profiles", "name_mismatch_flag", "TINYINT(1) NOT NULL DEFAULT 0");
    await addColumnIfMissing("alumni_profiles", "supporting_proof_url", "VARCHAR(1000) NULL");
    await addColumnIfMissing("alumni_profiles", "supporting_proof_name", "VARCHAR(255) NULL");
    await addColumnIfMissing("alumni_profiles", "supporting_proof_type", "VARCHAR(100) NULL");
    await addColumnIfMissing("alumni_profiles", "supporting_proof_size", "BIGINT UNSIGNED NULL");

    const [indexes] = await getPool().query<Array<RowDataPacket & { INDEX_NAME: string }>>(
      `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'alumni_profiles' AND INDEX_NAME = 'uq_alumni_id_no'`,
    );
    if (indexes.length === 0) {
      try {
        await getPool().query("CREATE UNIQUE INDEX uq_alumni_id_no ON alumni_profiles (id_no)");
      } catch (error) {
        // Application checks still protect claims; legacy duplicates require OARCC cleanup.
        console.warn("[identity] Could not create unique id_no index; check legacy duplicates.", error);
      }
    }
  })().catch((error) => {
    schemaReady = null;
    throw error;
  });

  return schemaReady;
}

export async function inspectAlumniMatch(input: {
  idNo: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  batchYear?: number | string | null;
}): Promise<AlumniMatchResult> {
  await ensureAlumniIdentitySchema();

  const idNo = normalizeStudentId(input.idNo);
  if (!idNo) {
    return { matchType: "new_alumnus", message: "", idExists: false, nameMatches: false, claimed: false, batchYearMatches: true };
  }

  const idMatchKey = studentIdMatchKey(idNo);
  const profileIdMatch = "REPLACE(REPLACE(TRIM(COALESCE(p.id_no, '')), '-', ''), ' ', '')";
  const schoolIdMatch = "REPLACE(REPLACE(TRIM(COALESCE(e.school_id_no, '')), '-', ''), ' ', '')";
  const [rows] = await getPool().query<AlumniMatchRow[]>(
    `SELECT p.id, p.user_id, p.first_name, p.middle_name, p.last_name, p.batch_year,
            p.is_claimed, p.verification_status,
            u.is_active AS user_is_active, u.email AS user_email
       FROM alumni_profiles p
       LEFT JOIN users u ON u.id = p.user_id
       LEFT JOIN alumni_education e
         ON e.user_id = p.user_id AND e.level = 'Baccalaureate Degree'
      WHERE (${profileIdMatch} = ? OR ${schoolIdMatch} = ?)
        AND COALESCE(p.is_deleted, 0) = 0
      LIMIT 1`,
    [idMatchKey, idMatchKey],
  );

  const row = rows[0];
  if (!row) {
    return { matchType: "new_alumnus", message: "", idExists: false, nameMatches: false, claimed: false, batchYearMatches: true };
  }

  const officialName: AlumniNameParts = {
    firstName: row.first_name ?? "",
    middleName: row.middle_name ?? "",
    lastName: row.last_name ?? "",
  };
  const enteredName: AlumniNameParts = {
    firstName: input.firstName,
    middleName: input.middleName ?? "",
    lastName: input.lastName,
  };
  const nameMatches = alumniNameMatches(enteredName, officialName);
  const claimed = Number(row.is_claimed ?? 1) === 1;
  const activeLogin = Number(row.user_is_active ?? 1) === 1 && Boolean(row.user_email?.trim());
  const effectiveClaimed = claimed || activeLogin;

  const requestedBatch = Number(input.batchYear ?? 0);
  const officialBatch = Number(row.batch_year ?? 0);
  const batchYearMatches =
    !Number.isFinite(requestedBatch) || requestedBatch <= 0 || !officialBatch || requestedBatch === officialBatch;

  const base = { idExists: true, nameMatches, claimed: effectiveClaimed, batchYearMatches };
  const internal = { profileId: row.id, userId: row.user_id };

  if (effectiveClaimed) {
    return { matchType: "claimed_duplicate", message: IDENTITY_CLAIM_BLOCKED_MESSAGE, ...base, ...internal };
  }
  if (!nameMatches) return { matchType: "name_mismatch", message: OARCC_NAME_MISMATCH_MESSAGE, ...base, ...internal };
  // Optional corroboration: callers may supply graduation/admission batch year when known.
  if (!batchYearMatches) return { matchType: "name_mismatch", message: OARCC_NAME_MISMATCH_MESSAGE, ...base, ...internal };
  return { matchType: "unclaimed_match", message: AUTO_VERIFIED_MESSAGE, ...base, ...internal };
}

export async function logIdentitySecurityEvent(
  event: "IDENTITY_CLAIM_BLOCKED" | "AUTO_VERIFIED" | "NAME_MISMATCH",
  details: { idNo: string; name?: string; source?: string; entityId?: number | null },
): Promise<void> {
  try {
    await getPool().execute(
      `INSERT INTO activity_log (actor_user_id, actor_name, action, entity_type, entity_id)
       VALUES (NULL, 'AlumTrack Security', ?, 'identity_verification', ?)`,
      [`${event} - ${details.name ?? ""} - ${details.idNo}`.slice(0, 255), details.entityId ?? null],
    );
  } catch (error) {
    // Registration should not fail solely because an audit insert failed, but log server-side.
    console.error(`[identity] Failed to write ${event}:`, error);
  }
}

export function identitySearchKey(value: string): string {
  return normalizeNamePart(value);
}
