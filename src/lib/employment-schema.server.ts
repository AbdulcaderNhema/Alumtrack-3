import type { RowDataPacket } from "mysql2/promise";

import { getPool } from "./db.server";

let promise: Promise<void> | null = null;

async function addColumnIfMissing(column: string, definition: string): Promise<void> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'alumni_employment' AND COLUMN_NAME = ?`,
    [column],
  );
  if (rows.length > 0) return;
  await getPool().query(`ALTER TABLE alumni_employment ADD COLUMN \`${column}\` ${definition}`);
}

/** Idempotently add employment date columns + safe checks to TiDB. */
export function ensureEmploymentDateColumns(): Promise<void> {
  if (!promise) {
    promise = (async () => {
      await getPool().query(`
        CREATE TABLE IF NOT EXISTS alumni_employment (
          id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
          user_id BIGINT UNSIGNED NOT NULL,
          PRIMARY KEY (id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `).catch(() => undefined);
      await addColumnIfMissing("date_employed", "DATE NULL");
      await addColumnIfMissing("date_separated", "DATE NULL");
    })().catch((error) => { promise = null; throw error; });
  }
  return promise;
}
