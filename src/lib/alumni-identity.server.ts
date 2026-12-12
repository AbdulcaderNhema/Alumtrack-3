import type { RowDataPacket } from "mysql2/promise";

import { verifyPassword } from "./auth.server";
import { getPool } from "./db.server";
import {
  countMatchingNameParts,
  GLOBAL_ID_BLOCKED_MESSAGE,
  normalizeBirthDateKey,
  normalizeNamePart,
  normalizeStudentId,
  RECORD_SOURCE_ALUMNI_REGISTERED,
  RECORD_SOURCE_IMPORTED,
  studentIdMatchKey,
  TIER_1_MATCH_MESSAGE,
  TIER_2_MATCH_MESSAGE,
  TIER_3_BLOCK_MESSAGE,
  type AlumniNameParts,
  type AlumniRecordSource,
} from "./student-id";

/**
 * Shared password assigned by the OARCC CSV import. Historical imports still
 * carry it, which lets the one-time backfill recognise unclaimed records that
 * were created before `record_source` existed.
 */
export const LEGACY_IMPORT_DEFAULT_PASSWORD = "Alumtrack2026!";

export const IDENTITY_CLAIM_BLOCKED_MESSAGE = GLOBAL_ID_BLOCKED_MESSAGE;
export const OARCC_NAME_MISMATCH_MESSAGE = TIER_2_MATCH_MESSAGE;
export const AUTO_VERIFIED_MESSAGE = TIER_1_MATCH_MESSAGE;

export type AlumniMatchType =
  | "claimed_duplicate"
  | "tier_full_match"
  | "tier_partial_name_match"
  | "tier_identity_failed"
  | "tier_unlisted";

export type AlumniMatchResult = {
  matchType: AlumniMatchType;
  message: string;
  /** Internal profile id; never returned by the public real-time endpoint. */
  profileId?: number;
  userId?: number;
  /** Whether the normalized ID exists in any OARCC/claimed/unclaimed profile. */
  idExists: boolean;
  /** Number of matching official name parts (0–3). */
  namePartsMatched: number;
  /** Whether the submitted birth date matches the official record. */
  birthDateMatches: boolean;
  claimed: boolean;
  batchYearMatches: boolean;
};

type AlumniMatchRow = RowDataPacket & {
  id: number;
  user_id: number;
  first_name: string | null;
  middle_name: string | null;
  last_name: string | null;
  birth_date: Date | string | null;
  batch_year: number | string | null;
  is_claimed: number | boolean | null;
  record_source: string | null;
  verification_status: string | null;
  user_is_active: number | boolean | null;
  user_email: string | null;
};

let schemaReady: Promise<void> | null = null;

async function addColumnIfMissing(table: string, column: string, definition: string): Promise<boolean> {
  const pool = getPool();
  const [rows] = await pool.query<Array<RowDataPacket & { COLUMN_NAME: string }>>(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column],
  );
  if (rows.length === 0) {
    await pool.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    return true;
  }
  return false;
}

type RecordSourceBackfillRow = RowDataPacket & {
  id: number;
  user_id: number | null;
  is_claimed: number | boolean | null;
  verification_method: string | null;
  record_source: string | null;
  user_is_active: number | boolean | null;
  password_hash: string | null;
};

/**
 * One-time (idempotent) classification of existing profiles.
 *
 * `imported` means OARCC/Admin created the row from a masterlist and the real
 * alumnus has not claimed it yet, so registration may update it in place.
 * Everything self-registered (or impossible to prove otherwise) stays
 * `alumni_registered` and is locked.
 */
async function backfillRecordSource(): Promise<void> {
  const pool = getPool();
  const [rows] = await pool.query<RecordSourceBackfillRow[]>(
    `SELECT p.id, p.user_id, p.is_claimed, p.verification_method, p.record_source,
            u.is_active AS user_is_active, u.password_hash
       FROM alumni_profiles p
       LEFT JOIN users u ON u.id = p.user_id
      WHERE p.record_source IS NULL AND COALESCE(p.is_deleted, 0) = 0`,
  );

  if (rows.length === 0) {
    await pool.query(
      `UPDATE alumni_profiles SET record_source = ? WHERE record_source IS NULL`,
      [RECORD_SOURCE_ALUMNI_REGISTERED],
    );
    return;
  }

  let imported = 0;
  for (const row of rows) {
    const method = String(row.verification_method ?? "");
    const inactivePlaceholder = Number(row.user_is_active ?? 1) === 0;
    const adminVerifiedImport = method === "admin_verified";
    const claimed = Number(row.is_claimed ?? 1) === 1;
    let source: AlumniRecordSource = RECORD_SOURCE_ALUMNI_REGISTERED;

    if (inactivePlaceholder || adminVerifiedImport) {
      source = RECORD_SOURCE_IMPORTED;
    } else if (claimed && method !== "auto_id_name_match" && row.password_hash) {
      // Historical CSV imports still use the shared OARCC import password.
      const usesImportPassword = await verifyPassword(
        LEGACY_IMPORT_DEFAULT_PASSWORD,
        row.password_hash,
      ).catch(() => false);
      if (usesImportPassword) source = RECORD_SOURCE_IMPORTED;
    }

    await pool.execute(
      "UPDATE alumni_profiles SET record_source = ?, is_claimed = ? WHERE id = ?",
      [source, source === RECORD_SOURCE_IMPORTED ? 0 : 1, row.id],
    );
    if (source === RECORD_SOURCE_IMPORTED) imported += 1;
  }

  // Soft-deleted rows are not classified above but must never stay NULL once
  // the column becomes NOT NULL.
  await pool.query(
    `UPDATE alumni_profiles SET record_source = ? WHERE record_source IS NULL`,
    [RECORD_SOURCE_ALUMNI_REGISTERED],
  );

  console.info(
    `[identity] record_source backfill: ${imported} imported, ${rows.length - imported} alumni registered.`,
  );
}

async function ensureRecordSourceColumn(): Promise<void> {
  await addColumnIfMissing("alumni_profiles", "record_source", "VARCHAR(20) NULL");
  await backfillRecordSource();

  const pool = getPool();
  const [columns] = await pool.query<Array<RowDataPacket & { IS_NULLABLE: string }>>(
    `SELECT IS_NULLABLE FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'alumni_profiles' AND COLUMN_NAME = 'record_source'`,
  );
  if (columns[0]?.IS_NULLABLE === "YES") {
    await pool.query(
      `ALTER TABLE alumni_profiles MODIFY COLUMN record_source VARCHAR(20) NOT NULL DEFAULT 'alumni_registered'`,
    );
  }

  const [indexes] = await pool.query<Array<RowDataPacket & { INDEX_NAME: string }>>(
    `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'alumni_profiles' AND INDEX_NAME = 'idx_profiles_record_source'`,
  );
  if (indexes.length === 0) {
    await pool.query("CREATE INDEX idx_profiles_record_source ON alumni_profiles (record_source)");
  }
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
    await addColumnIfMissing("alumni_profiles", "supporting_proofs_json", "LONGTEXT NULL");
    await ensureRecordSourceColumn();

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
  birthDate?: string | null;
  batchYear?: number | string | null;
}): Promise<AlumniMatchResult> {
  await ensureAlumniIdentitySchema();

  const idNo = normalizeStudentId(input.idNo);
  const unlisted = (): AlumniMatchResult => ({
    matchType: "tier_unlisted",
    message: "",
    idExists: false,
    namePartsMatched: 0,
    birthDateMatches: false,
    claimed: false,
    batchYearMatches: true,
  });
  if (!idNo) return unlisted();

  const idMatchKey = studentIdMatchKey(idNo);
  // School ID No. is the official identity key. System-generated legacy
  // `alumni_profiles.id_no` values are intentionally ignored for matching.
  const schoolIdExpr = "REPLACE(REPLACE(TRIM(COALESCE(e.school_id_no, '')), '-', ''), ' ', '')";
  const [rows] = await getPool().query<AlumniMatchRow[]>(
    `SELECT p.id, p.user_id, p.first_name, p.middle_name, p.last_name, p.birth_date, p.batch_year,
            p.is_claimed, p.record_source, p.verification_status,
            u.is_active AS user_is_active, u.email AS user_email
       FROM alumni_profiles p
       LEFT JOIN users u ON u.id = p.user_id
       INNER JOIN alumni_education e ON e.user_id = p.user_id
      WHERE ${schoolIdExpr} = ?
        AND COALESCE(p.is_deleted, 0) = 0`,
    [idMatchKey],
  );

  if (rows.length === 0) return unlisted();

  const enteredName: AlumniNameParts = {
    firstName: input.firstName,
    middleName: input.middleName ?? "",
    lastName: input.lastName,
  };
  const enteredBirthDate = normalizeBirthDateKey(input.birthDate ?? null);

  const scored = rows.map((row) => {
    const officialName: AlumniNameParts = {
      firstName: row.first_name ?? "",
      middleName: row.middle_name ?? "",
      lastName: row.last_name ?? "",
    };
    const namePartsMatched = countMatchingNameParts(enteredName, officialName);
    const birthDateMatches =
      Boolean(enteredBirthDate) && enteredBirthDate === normalizeBirthDateKey(row.birth_date);
    // Only `alumni_registered` rows are locked. Imported masterlist rows stay
    // claimable regardless of their placeholder account state.
    const recordSource: AlumniRecordSource =
      row.record_source === RECORD_SOURCE_IMPORTED
        ? RECORD_SOURCE_IMPORTED
        : row.record_source === RECORD_SOURCE_ALUMNI_REGISTERED
          ? RECORD_SOURCE_ALUMNI_REGISTERED
          : Number(row.is_claimed ?? 1) === 1
            ? RECORD_SOURCE_ALUMNI_REGISTERED
            : RECORD_SOURCE_IMPORTED;
    const globallyBlocked = recordSource === RECORD_SOURCE_ALUMNI_REGISTERED;
    const requestedBatch = Number(input.batchYear ?? 0);
    const officialBatch = Number(row.batch_year ?? 0);
    const batchYearMatches =
      !Number.isFinite(requestedBatch) || requestedBatch <= 0 || !officialBatch || requestedBatch === officialBatch;
    return { row, namePartsMatched, birthDateMatches, globallyBlocked, recordSource, batchYearMatches };
  });

  const blocked = scored.find((entry) => entry.globallyBlocked);
  if (blocked) {
    return {
      matchType: "claimed_duplicate",
      message: GLOBAL_ID_BLOCKED_MESSAGE,
      idExists: true,
      namePartsMatched: blocked.namePartsMatched,
      birthDateMatches: blocked.birthDateMatches,
      claimed: true,
      batchYearMatches: blocked.batchYearMatches,
      profileId: blocked.row.id,
      userId: blocked.row.user_id,
    };
  }

  const best = scored.reduce((current, entry) => {
    const currentScore = Number(current.birthDateMatches) * 10 + current.namePartsMatched;
    const entryScore = Number(entry.birthDateMatches) * 10 + entry.namePartsMatched;
    return entryScore > currentScore ? entry : current;
  });

  const base = {
    idExists: true,
    namePartsMatched: best.namePartsMatched,
    birthDateMatches: best.birthDateMatches,
    claimed: false,
    batchYearMatches: best.batchYearMatches,
    profileId: best.row.id,
    userId: best.row.user_id,
  };

  if (!best.birthDateMatches || best.namePartsMatched < 2) {
    return { matchType: "tier_identity_failed", message: TIER_3_BLOCK_MESSAGE, ...base };
  }
  if (best.namePartsMatched === 3) {
    return { matchType: "tier_full_match", message: TIER_1_MATCH_MESSAGE, ...base };
  }
  return { matchType: "tier_partial_name_match", message: TIER_2_MATCH_MESSAGE, ...base };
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
