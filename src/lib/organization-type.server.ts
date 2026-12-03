import type { RowDataPacket } from "mysql2/promise";

import { getPool } from "./db.server";
import { RELIGIOUS_ORGANIZATION_KEYWORDS } from "./organization-type";

let schemaPromise: Promise<void> | null = null;

/** Add `organization_type`, then safely backfill legacy rows once. */
export function ensureOrganizationTypeColumn(): Promise<void> {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      const pool = getPool();
      const [columns] = await pool.query<RowDataPacket[]>(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE()
            AND TABLE_NAME = 'alumni_organizations'
            AND COLUMN_NAME = 'organization_type'`,
      );
      if (columns.length === 0) {
        try {
          await pool.query(
            `ALTER TABLE alumni_organizations
               ADD COLUMN organization_type ENUM('Secular','Non-secular') NULL DEFAULT 'Secular'`,
          );
        } catch (error) {
          if ((error as { code?: string }).code !== "ER_DUP_FIELDNAME") throw error;
        }
      }

      const religiousPredicate = RELIGIOUS_ORGANIZATION_KEYWORDS.map(
        () => "LOWER(name) LIKE ?",
      ).join(" OR ");
      const params = RELIGIOUS_ORGANIZATION_KEYWORDS.map((keyword) => `%${keyword}%`);
      await pool.execute(
        `UPDATE alumni_organizations
            SET organization_type = 'Non-secular'
          WHERE (organization_type IS NULL OR organization_type = '')
            AND (${religiousPredicate})`,
        params,
      );
      await pool.execute(
        `UPDATE alumni_organizations
            SET organization_type = 'Secular'
          WHERE organization_type IS NULL OR organization_type = ''`,
      );
    })().catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }
  return schemaPromise;
}
