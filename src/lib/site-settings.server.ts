import type { RowDataPacket } from "mysql2/promise";

import { requireAdmin } from "./admin.server";
import { getPool } from "./db.server";
import type { AdminActionResult } from "./admin.types";

export const HOMEPAGE_BANNER_KEY = "homepage_banner_url";
export const DEFAULT_HOMEPAGE_BANNER_URL = "/assets/hero-bg.jpg";

let tablePromise: Promise<void> | null = null;

/** Idempotently create `site_settings` (key/value) in TiDB. */
export function ensureSiteSettingsTable(): Promise<void> {
  if (!tablePromise) {
    tablePromise = (async () => {
      await getPool().query(`
        CREATE TABLE IF NOT EXISTS site_settings (
          \`key\` VARCHAR(191) NOT NULL,
          \`value\` TEXT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (\`key\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
    })().catch((error) => {
      tablePromise = null;
      throw error;
    });
  }
  return tablePromise;
}

/** Homepage hero banner image URL, or the default graduation banner. */
export async function getHomepageBannerUrl(): Promise<string> {
  try {
    await ensureSiteSettingsTable();
    const [rows] = await getPool().execute<RowDataPacket[]>(
      `SELECT \`value\` FROM site_settings WHERE \`key\` = ? LIMIT 1`,
      [HOMEPAGE_BANNER_KEY],
    );
    const value = typeof rows[0]?.["value"] === "string" ? String(rows[0]["value"]).trim() : "";
    return value || DEFAULT_HOMEPAGE_BANNER_URL;
  } catch (error) {
    console.error("[site-settings] Homepage banner read failed:", error);
    return DEFAULT_HOMEPAGE_BANNER_URL;
  }
}

/** Head Admin only: persist a new banner URL, or reset to the default when url is null/empty. */
export async function saveHomepageBannerUrl(url: string | null): Promise<AdminActionResult> {
  const access = await requireAdmin("head");
  if (!access.ok) return { ok: false, message: access.message };
  try {
    await ensureSiteSettingsTable();
    const value = (url ?? "").trim();
    if (value === "") {
      await getPool().execute(`DELETE FROM site_settings WHERE \`key\` = ?`, [HOMEPAGE_BANNER_KEY]);
      return { ok: true, message: "Homepage banner reset to default." };
    }
    await getPool().execute(
      `INSERT INTO site_settings (\`key\`, \`value\`) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE \`value\` = VALUES(\`value\`)`,
      [HOMEPAGE_BANNER_KEY, value],
    );
    return { ok: true, message: "Homepage banner updated." };
  } catch (error) {
    console.error("[site-settings] Homepage banner save failed:", error);
    return {
      ok: false,
      message: error instanceof Error ? error.message : "The homepage banner could not be saved.",
    };
  }
}
