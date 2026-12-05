import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";

import { getSessionUser, hashPassword, verifyPassword } from "./auth.server";
import { getPool } from "./db.server";
import {
  DEFAULT_PRIVACY_SETTINGS,
  type PrivacySettings,
  type PrivacySettingsResult,
  type SettingsActionResult,
} from "./settings.types";

type PrivacyColumn = {
  key: keyof PrivacySettings;
  column: string;
  aliases: string[];
  defaultValue: 0 | 1;
};

/** Maps each app setting to its primary DB column plus compatible aliases. */
const COLUMNS: PrivacyColumn[] = [
  { key: "publicShowContact", column: "public_show_contact", aliases: ["show_contact_public"], defaultValue: 0 },
  { key: "publicShowEmail", column: "public_show_email", aliases: ["show_email_public"], defaultValue: 0 },
  { key: "publicShowEmployment", column: "public_show_employment", aliases: ["show_job_public"], defaultValue: 1 },
  { key: "publicIncludeRegionStats", column: "public_include_region_stats", aliases: ["include_regional_stats"], defaultValue: 1 },
  { key: "gisShowWorkplace", column: "gis_show_workplace", aliases: ["map_workplace", "show_on_map"], defaultValue: 1 },
  { key: "gisNearbyDiscovery", column: "gis_nearby_discovery", aliases: ["allow_nearby_connect"], defaultValue: 1 },
  { key: "gisCityOnly", column: "gis_city_only", aliases: ["pin_city_only"], defaultValue: 0 },
  { key: "directoryShowFacebook", column: "directory_show_facebook", aliases: ["show_facebook"], defaultValue: 0 },
  { key: "directoryShowWorkplace", column: "directory_show_workplace", aliases: ["show_workplace_directory"], defaultValue: 1 },
  { key: "directoryShowRegion", column: "directory_show_region", aliases: ["show_region_directory"], defaultValue: 1 },
  { key: "directoryShowMobile", column: "directory_show_mobile", aliases: ["show_mobile_directory"], defaultValue: 0 },
  { key: "notifyEvents", column: "notify_events", aliases: [], defaultValue: 1 },
  { key: "notifyJobs", column: "notify_jobs", aliases: [], defaultValue: 1 },
];

const PRIMARY_COLUMN_NAMES = COLUMNS.map((entry) => entry.column);
const DB_COLUMN_NAMES = COLUMNS.flatMap((entry) => [entry.column, ...entry.aliases]);
const COLUMN_BY_KEY = new Map<string, PrivacyColumn>(COLUMNS.map((entry) => [entry.key, entry]));

type SettingsRow = RowDataPacket & Record<string, unknown>;

function isTrue(value: unknown): boolean {
  return value === true || value === 1 || value === "1" || value === 1n || value === "true" || value === "TRUE";
}

function sqlIdentifier(name: string): string {
  return `\`${name.replace(/`/g, "``")}\``;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  try {
    return JSON.stringify(error);
  } catch {
    return "Unknown database error.";
  }
}

async function addColumnIfMissing(column: string, defaultValue: 0 | 1): Promise<void> {
  const pool = getPool();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT COLUMN_NAME
       FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'alumni_privacy_settings'
        AND COLUMN_NAME = ?`,
    [column],
  );
  if (rows.length > 0) return;
  await pool.query(
    `ALTER TABLE alumni_privacy_settings ADD COLUMN ${sqlIdentifier(column)} TINYINT(1) NOT NULL DEFAULT ${defaultValue}`,
  );
}

/** Idempotently create/upgrade `alumni_privacy_settings` in TiDB Cloud. */
export async function ensurePrivacySettingsSchema(): Promise<void> {
  const pool = getPool();
  const aliasColumns = DB_COLUMN_NAMES.filter((name, index, list) => list.indexOf(name) === index)
    .filter((name) => !PRIMARY_COLUMN_NAMES.includes(name));
  const columnDefs = DB_COLUMN_NAMES.filter((name, index, list) => list.indexOf(name) === index)
    .map((name) => `${sqlIdentifier(name)} TINYINT(1) NOT NULL DEFAULT ${COLUMNS.find((entry) => entry.column === name || entry.aliases.includes(name))?.defaultValue ?? 1}`);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS alumni_privacy_settings (
      user_id BIGINT UNSIGNED NOT NULL,
      ${columnDefs.join(",\n      ")},
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  for (const column of aliasColumns) {
    await addColumnIfMissing(column, COLUMNS.find((entry) => entry.aliases.includes(column))?.defaultValue ?? 1);
  }
  // Existing tables may predate any of the app columns as well.
  for (const entry of COLUMNS) {
    await addColumnIfMissing(entry.column, entry.defaultValue);
  }
}

function fromRow(row: SettingsRow): PrivacySettings {
  const settings = { ...DEFAULT_PRIVACY_SETTINGS };
  for (const entry of COLUMNS) {
    const raw =
      row[entry.column] ??
      entry.aliases.map((alias) => row[alias]).find((value) => value !== null && value !== undefined);
    settings[entry.key] = raw === null || raw === undefined ? DEFAULT_PRIVACY_SETTINGS[entry.key] : isTrue(raw);
  }
  return settings;
}

/** Saved preferences for the signed-in account, or defaults when none are saved yet. */
export async function getMyPrivacySettings(): Promise<PrivacySettingsResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, message: "Sign in to manage your privacy settings." };

  try {
    await ensurePrivacySettingsSchema();
    const [rows] = await getPool().execute<SettingsRow[]>(
      `SELECT ${DB_COLUMN_NAMES.join(", ")} FROM alumni_privacy_settings WHERE user_id = ?`,
      [Number(user.id)],
    );
    const row = rows[0];
    return { ok: true, settings: row ? fromRow(row) : { ...DEFAULT_PRIVACY_SETTINGS } };
  } catch (error) {
    console.error("[settings] Privacy settings query failed:", error);
    return { ok: false, message: "Your settings could not be loaded right now." };
  }
}

function writeValues(settings: PrivacySettings, key: keyof PrivacySettings): number {
  return settings[key] ? 1 : 0;
}

/** Save every toggle at once with a TiDB-compatible `VALUES()` upsert. */
export async function saveMyPrivacySettings(
  settings: PrivacySettings,
): Promise<SettingsActionResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, message: "Sign in to manage your privacy settings." };

  try {
    await ensurePrivacySettingsSchema();
    const pool = getPool();
    const userId = Number(user.id);
    const valuesByColumn = new Map<string, number>();
    for (const entry of COLUMNS) {
      const value = writeValues(settings, entry.key);
      valuesByColumn.set(entry.column, value);
      for (const alias of entry.aliases) valuesByColumn.set(alias, value);
    }

    const columns = [...valuesByColumn.keys()];
    const placeholders = columns.map(() => "?").join(", ");
    const updates = columns.map((column) => `${sqlIdentifier(column)} = VALUES(${sqlIdentifier(column)})`).join(", ");
    await pool.execute(
      `INSERT INTO alumni_privacy_settings (user_id, ${columns.map(sqlIdentifier).join(", ")})
       VALUES (?, ${placeholders})
       ON DUPLICATE KEY UPDATE ${updates}`,
      [userId, ...columns.map((column) => valuesByColumn.get(column) ?? 0)],
    );
    return { ok: true, message: "Your privacy & settings have been saved." };
  } catch (error) {
    const detail = errorMessage(error);
    console.error("[settings] Privacy settings save failed:", error);
    return { ok: false, message: `Your settings could not be saved. Please try again. ${detail}`, error: detail };
  }
}

/** Saves one switch without clobbering other columns. */
export async function saveMyPrivacySetting(key: string, value: boolean): Promise<SettingsActionResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, message: "Sign in to manage your privacy settings." };

  const entry = COLUMN_BY_KEY.get(key);
  if (!entry) return { ok: false, message: "That setting is not available." };

  try {
    await ensurePrivacySettingsSchema();
    const pool = getPool();
    const userId = Number(user.id);
    const columns = [entry.column, ...entry.aliases];
    const intValue = value ? 1 : 0;
    await pool.execute(
      `INSERT INTO alumni_privacy_settings (user_id, ${columns.map(sqlIdentifier).join(", ")})
       VALUES (?, ${columns.map(() => "?").join(", ")})
       ON DUPLICATE KEY UPDATE ${columns.map((column) => `${sqlIdentifier(column)} = VALUES(${sqlIdentifier(column)})`).join(", ")}`,
      [userId, ...columns.map(() => intValue)],
    );
    return { ok: true, message: "Your privacy settings were saved." };
  } catch (error) {
    const detail = errorMessage(error);
    console.error("[settings] Privacy settings save failed:", error);
    return { ok: false, message: `Your settings could not be saved. Please try again. ${detail}`, error: detail };
  }
}

export async function changeMyPassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<SettingsActionResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, message: "Sign in to change your password." };

  try {
    if (!input.currentPassword) return { ok: false, message: "Enter your current password." };
    if (input.newPassword.length < 8) {
      return { ok: false, message: "The new password must be at least 8 characters long." };
    }
    if (input.newPassword.length > 200) return { ok: false, message: "The new password is too long." };
    if (input.newPassword === input.currentPassword) {
      return { ok: false, message: "Choose a password that is different from your current one." };
    }

    const userId = Number(user.id);
    const [rows] = await getPool().execute<RowDataPacket[]>(
      `SELECT password_hash
         FROM users
        WHERE id = ?
          AND is_active = 1
          AND COALESCE(is_deleted, 0) = 0
        LIMIT 1`,
      [userId],
    );
    const stored = rows[0]?.["password_hash"] as string | undefined;
    if (!stored) return { ok: false, message: "Your account could not be found." };

    if (!(await verifyPassword(input.currentPassword, stored))) {
      return { ok: false, message: "Your current password is incorrect." };
    }
    if (await verifyPassword(input.newPassword, stored)) {
      return { ok: false, message: "Choose a password that is different from your current one." };
    }

    const passwordHash = await hashPassword(input.newPassword);
    const [updateResult] = await getPool().execute<ResultSetHeader>(
      `UPDATE users
          SET password_hash = ?
        WHERE id = ?
          AND is_active = 1
          AND COALESCE(is_deleted, 0) = 0`,
      [passwordHash, userId],
    );
    if (Number(updateResult.affectedRows ?? 0) < 1) {
      return { ok: false, message: "Your password could not be changed right now. Please try again." };
    }
    return { ok: true, message: "Your password has been updated." };
  } catch (error) {
    console.error("[settings] Password change failed:", error);
    return { ok: false, message: "Your password could not be changed right now. Please try again." };
  }
}
