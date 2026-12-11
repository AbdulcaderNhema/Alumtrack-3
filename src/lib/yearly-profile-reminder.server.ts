import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";

import { requireAdmin } from "./admin.server";
import { getSessionUser } from "./auth.server";
import { getPool } from "./db.server";

export const YEARLY_PROFILE_REMINDER_TYPE = "yearly_profile_update";
export const PROFILE_UPDATE_INTERVAL_DAYS = 365;
export const REMINDER_WINDOW_DAYS = 30;
export const PROFILE_UPDATE_INTERVAL_MS = PROFILE_UPDATE_INTERVAL_DAYS * 24 * 60 * 60 * 1000;
export const REMINDER_WINDOW_MS = REMINDER_WINDOW_DAYS * 24 * 60 * 60 * 1000;

export type YearlyProfileReminderStatus = {
  ok: true;
  userId: number;
  due: boolean;
  daysSinceUpdate: number;
  lastProfileUpdatedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  lastReminderAt: string | null;
  reminderWindowOpen: boolean;
};

export type YearlyProfileReminderError = { ok: false; message: string };

type ProfileReminderRow = RowDataPacket & {
  user_id: number;
  last_profile_updated_at: Date | string | null;
  updated_at: Date | string | null;
  created_at: Date | string | null;
  last_reminder_at: Date | string | null;
};

type DueUserRow = RowDataPacket & { user_id: number };

function timestamp(value: Date | string | null | undefined): number | null {
  if (!value) return null;
  try {
    const date = value instanceof Date ? value : new Date(value);
    const time = date.getTime();
    return Number.isFinite(time) ? time : null;
  } catch {
    return null;
  }
}

function isoDate(value: Date | string | null | undefined): string | null {
  const time = timestamp(value);
  return time === null ? null : new Date(time).toISOString();
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

let schemaReady: Promise<void> | null = null;

/** Add the yearly reminder columns/table at runtime for existing Lovable/MySQL deployments. */
export function ensureYearlyProfileReminderSchema(): Promise<void> {
  if (schemaReady) return schemaReady;

  schemaReady = (async () => {
    const pool = getPool();

    const [columns] = await pool.query<Array<RowDataPacket & { COLUMN_NAME: string }>>(
      `SELECT COLUMN_NAME
         FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'alumni_profiles'
          AND COLUMN_NAME = 'last_profile_updated_at'`,
    );
    if (columns.length === 0) {
      await pool.query("ALTER TABLE alumni_profiles ADD COLUMN last_profile_updated_at TIMESTAMP NULL AFTER updated_at");
    }

    await pool.query(
      `CREATE TABLE IF NOT EXISTS alumni_notification_log (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        user_id BIGINT UNSIGNED NOT NULL,
        notification_type VARCHAR(100) NOT NULL,
        trigger_source VARCHAR(50) NOT NULL DEFAULT 'automatic',
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        KEY idx_alumni_notification_user_type (user_id, notification_type, created_at),
        KEY idx_alumni_notification_created (created_at),
        CONSTRAINT fk_alumni_notification_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    );
  })().catch((error) => {
    schemaReady = null;
    throw error;
  });

  return schemaReady;
}

export async function getYearlyProfileReminderStatus(): Promise<
  YearlyProfileReminderStatus | YearlyProfileReminderError
> {
  const user = await getSessionUser();
  if (!user) return { ok: false, message: "Sign in with an alumni account to check yearly profile reminders." };
  if (user.role !== "alumni") return { ok: false, message: "Yearly profile reminders are available to alumni accounts." };

  try {
    await ensureYearlyProfileReminderSchema();
    const pool = getPool();
    const [rows] = await pool.query<ProfileReminderRow[]>(
      `SELECT p.user_id,
              p.last_profile_updated_at,
              p.updated_at,
              p.created_at,
              (SELECT MAX(n.created_at)
                 FROM alumni_notification_log n
                WHERE n.user_id = p.user_id
                  AND n.notification_type = ?) AS last_reminder_at
         FROM alumni_profiles p
        WHERE p.user_id = ?
          AND COALESCE(p.is_deleted, 0) = 0
        LIMIT 1`,
      [YEARLY_PROFILE_REMINDER_TYPE, user.id],
    );

    const row = rows[0];
    if (!row) return { ok: false, message: "Your alumni profile is not on record yet." };

    const createdAt = timestamp(row.created_at);
    const updatedAt = timestamp(row.updated_at);
    const lastProfileUpdatedAt = timestamp(row.last_profile_updated_at) ?? updatedAt ?? createdAt;
    const lastReminderAt = timestamp(row.last_reminder_at);
    const now = Date.now();
    const elapsed = lastProfileUpdatedAt === null ? 0 : Math.max(0, now - lastProfileUpdatedAt);
    const due = lastProfileUpdatedAt !== null && elapsed >= PROFILE_UPDATE_INTERVAL_MS;
    const reminderWindowOpen = lastReminderAt === null || now - lastReminderAt >= REMINDER_WINDOW_MS;

    return {
      ok: true,
      userId: user.id,
      due,
      daysSinceUpdate: lastProfileUpdatedAt === null ? 0 : Math.floor(elapsed / (24 * 60 * 60 * 1000)),
      lastProfileUpdatedAt: isoDate(row.last_profile_updated_at) ?? isoDate(row.updated_at) ?? isoDate(row.created_at),
      createdAt: isoDate(row.created_at),
      updatedAt: isoDate(row.updated_at),
      lastReminderAt: isoDate(row.last_reminder_at),
      reminderWindowOpen,
    };
  } catch (error) {
    console.error("[yearly-profile-reminder] Status query failed:", error);
    return { ok: false, message: errorMessage(error, "Yearly profile reminder status could not be loaded.") };
  }
}

/** Atomically enough claim a reminder, with a 30-day per-user reminder window. */
export async function claimYearlyProfileReminder(source = "automatic"): Promise<
  { ok: true; claimed: boolean; status?: YearlyProfileReminderStatus } | YearlyProfileReminderError
> {
  const user = await getSessionUser();
  if (!user) return { ok: false, message: "Sign in with an alumni account to receive profile reminders." };
  if (user.role !== "alumni") return { ok: false, message: "Only alumni accounts receive profile reminders." };

  try {
    await ensureYearlyProfileReminderSchema();
    const status = await getYearlyProfileReminderStatus();
    if (!status.ok) return status;
    if (!status.due || !status.reminderWindowOpen) return { ok: true, claimed: false, status };

    const [result] = await getPool().execute<ResultSetHeader>(
      `INSERT INTO alumni_notification_log (user_id, notification_type, trigger_source)
       VALUES (?, ?, ?)`,
      [user.id, YEARLY_PROFILE_REMINDER_TYPE, source.slice(0, 50)],
    );
    return { ok: true, claimed: result.affectedRows > 0, status };
  } catch (error) {
    console.error("[yearly-profile-reminder] Claim failed:", error);
    return { ok: false, message: errorMessage(error, "The reminder could not be recorded.") };
  }
}

export async function sendYearlyProfileUpdateReminders(): Promise<
  { ok: true; message: string; dueCount: number; sentCount: number } | { ok: false; message: string }
> {
  const access = await requireAdmin("standard");
  if (!access.ok) return { ok: false, message: access.message };

  try {
    await ensureYearlyProfileReminderSchema();
    const pool = getPool();
    const dueCondition = `COALESCE(p.last_profile_updated_at, p.updated_at, p.created_at) <= DATE_SUB(CURRENT_TIMESTAMP, INTERVAL ${PROFILE_UPDATE_INTERVAL_DAYS} DAY)`;
    const [dueRows] = await pool.query<DueUserRow[]>(
      `SELECT p.user_id
         FROM alumni_profiles p
        WHERE COALESCE(p.is_deleted, 0) = 0
          AND ${dueCondition}
        ORDER BY COALESCE(p.last_profile_updated_at, p.updated_at, p.created_at) ASC, p.id ASC`,
    );

    let sentCount = 0;
    for (const row of dueRows) {
      await pool.execute(
        `INSERT INTO alumni_notification_log (user_id, notification_type, trigger_source)
         VALUES (?, ?, 'admin')`,
        [row.user_id, YEARLY_PROFILE_REMINDER_TYPE],
      );
      sentCount += 1;
    }

    if (sentCount > 0) {
      await pool.execute(
        `INSERT INTO activity_log (actor_user_id, actor_name, action, entity_type, entity_id)
         VALUES (?, ?, ?, 'profile', NULL)`,
        [
          access.admin.id,
          access.admin.fullName ?? access.admin.email,
          `Sent yearly profile update reminders - ${sentCount} due alumni`,
        ],
      );
    }

    return {
      ok: true,
      message:
        sentCount === 0
          ? "No alumni are currently due for a yearly profile update reminder."
          : `Yearly update reminder recorded for ${sentCount} due alumni.`,
      dueCount: dueRows.length,
      sentCount,
    };
  } catch (error) {
    console.error("[yearly-profile-reminder] Admin trigger failed:", error);
    return { ok: false, message: errorMessage(error, "Yearly update reminders could not be sent.") };
  }
}
