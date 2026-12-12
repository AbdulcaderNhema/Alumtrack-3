import type { RowDataPacket } from "mysql2/promise";

import { getPool } from "./db.server";
import {
  countMatchingNameParts,
  GLOBAL_ID_BLOCKED_MESSAGE,
  isNineDigitMsuStudentId,
  normalizeBirthDateKey,
  normalizeNamePart,
  normalizeStudentId,
  studentIdMatchKey,
  TIER_1_MATCH_MESSAGE,
  TIER_2_MATCH_MESSAGE,
  TIER_3_BLOCK_MESSAGE,
  type AlumniNameParts,
} from "./student-id";

export const IDENTITY_CLAIM_BLOCKED_MESSAGE = GLOBAL_ID_BLOCKED_MESSAGE;
export const OARCC_NAME_MISMATCH_MESSAGE = TIER_2_MATCH_MESSAGE;
export const AUTO_VERIFIED_MESSAGE = TIER_1_MATCH_MESSAGE;

export type AlumniMatchType =
  | "claimed_duplicate"
  | "tier_full_match"
  | "tier_partial_name_match"
  | "tier_identity_failed"
  | "tier_unlisted"
  | "tier_unlisted_legacy";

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
    await addColumnIfMissing("alumni_profiles", "supporting_proofs_json", "LONGTEXT NULL");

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
    matchType: isNineDigitMsuStudentId(idNo) ? "tier_unlisted" : "tier_unlisted_legacy",
    message: "",
    idExists: false,
    namePartsMatched: 0,
    birthDateMatches: false,
    claimed: false,
    batchYearMatches: true,
  });
  if (!idNo) return unlisted();

  const idMatchKey = studentIdMatchKey(idNo);
  const normalizedIdExpr = (column: string) =>
    `REPLACE(REPLACE(TRIM(COALESCE(${column}, '')), '-', ''), ' ', '')`;
  const idNoExpr = normalizedIdExpr("p.id_no");
  const submittedIdExpr = normalizedIdExpr("p.submitted_id_no");
  const schoolIdExpr = normalizedIdExpr("e.school_id_no");
  const [rows] = await getPool().query<AlumniMatchRow[]>(
    `SELECT p.id, p.user_id, p.first_name, p.middle_name, p.last_name, p.birth_date, p.batch_year,
            p.is_claimed, p.verification_status,
            u.is_active AS user_is_active, u.email AS user_email
       FROM alumni_profiles p
       LEFT JOIN users u ON u.id = p.user_id
       LEFT JOIN alumni_education e ON e.user_id = p.user_id
      WHERE (${idNoExpr} = ? OR ${submittedIdExpr} = ? OR ${schoolIdExpr} = ?)
        AND COALESCE(p.is_deleted, 0) = 0`,
    [idMatchKey, idMatchKey, idMatchKey],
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
    const claimed = Number(row.is_claimed ?? 1) === 1;
    const activeLogin = Number(row.user_is_active ?? 1) === 1 && Boolean(row.user_email?.trim());
    const globallyBlocked = claimed || (row.verification_status === "verified" && activeLogin);
    const requestedBatch = Number(input.batchYear ?? 0);
    const officialBatch = Number(row.batch_year ?? 0);
    const batchYearMatches =
      !Number.isFinite(requestedBatch) || requestedBatch <= 0 || !officialBatch || requestedBatch === officialBatch;
    return { row, namePartsMatched, birthDateMatches, globallyBlocked, claimed, activeLogin, batchYearMatches };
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
