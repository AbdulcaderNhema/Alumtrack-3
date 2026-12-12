/**
 * One-off, guarded cleanup for two QA duplicate alumni rows.
 *
 * Run with: node --env-file=.env scripts/cleanup-qa-duplicates.mjs
 *
 * The script is idempotent: it only deletes rows whose id, user id, name, and
 * identity values exactly match the known QA records. The clean records
 * ("Juan Santos Dela Cruz" and the verified David Marcus Morretti record)
 * remain untouched.
 */
import mysql from "mysql2/promise";
import { readFileSync } from "node:fs";

const required = (name) => {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable ${name}`);
  return value;
};

const caBase64 = process.env["DB_SSL_CA_BASE64"]?.trim();
const ssl = /^(1|true|yes|required)$/i.test(process.env["DB_SSL"]?.trim() ?? "")
  ? {
      minVersion: "TLSv1.2",
      rejectUnauthorized: true,
      ...(caBase64 ? { ca: Buffer.from(caBase64, "base64").toString("utf8") } : {}),
    }
  : undefined;

const pool = mysql.createPool({
  host: process.env["DB_HOST"] ?? "127.0.0.1",
  port: Number(process.env["DB_PORT"] ?? 3306),
  user: required("DB_USER"),
  password: process.env["DB_PASSWORD"] ?? "",
  database: required("DB_NAME"),
  charset: "utf8mb4",
  timezone: "Z",
  waitForConnections: true,
  connectionLimit: 2,
  queueLimit: 0,
  ...(ssl ? { ssl } : {}),
});

const TARGETS = [
  {
    profileId: 1252726,
    userId: 4061128,
    firstName: "Juan",
    middleName: "Santos",
    lastName: "Dela",
    idNo: null,
    submittedIdNo: "202099880",
  },
  {
    profileId: 1252725,
    userId: 4061127,
    firstName: "David",
    middleName: "Marcus",
    lastName: "Morretti",
    idNo: "202096248",
    submittedIdNo: "202096248",
  },
  {
    profileId: 1282725,
    userId: 4091127,
    firstName: "Federico",
    middleName: "Luciano",
    lastName: "Volkov",
    idNo: "2022-248926",
    submittedIdNo: "2022-248926",
  },
];

const normalize = (value) =>
  String(value ?? "")
    .trim()
    .replace(/\s+/g, "")
    .replace(/-/g, "");

const tableExists = async (connection, table) => {
  const [rows] = await connection.execute(
    `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? LIMIT 1`,
    [table],
  );
  return rows.length > 0;
};

const deleteForUserIfTableExists = async (connection, table, userId) => {
  if (await tableExists(connection, table)) {
    await connection.execute(`DELETE FROM \`${table}\` WHERE user_id = ?`, [userId]);
  }
};

const connection = await pool.getConnection();
try {
  await connection.beginTransaction();

  for (const target of TARGETS) {
    const [rows] = await connection.execute(
      `SELECT id, user_id, first_name, middle_name, last_name, id_no, submitted_id_no, is_deleted
         FROM alumni_profiles
        WHERE id = ? AND user_id = ?
        LIMIT 1`,
      [target.profileId, target.userId],
    );
    const row = rows[0];
    if (!row) {
      console.log(`SKIP profile ${target.profileId}: already removed.`);
      continue;
    }

    const expectedName =
      String(row.first_name ?? "").trim() === target.firstName &&
      String(row.middle_name ?? "").trim() === target.middleName &&
      String(row.last_name ?? "").trim() === target.lastName;
    const expectedId =
      normalize(row.id_no) === normalize(target.idNo) &&
      normalize(row.submitted_id_no) === normalize(target.submittedIdNo);
    if (!expectedName || !expectedId || Number(row.is_deleted ?? 0) === 1) {
      await connection.rollback();
      throw new Error(`Refusing to delete profile ${target.profileId}: identity guard failed.`);
    }

    // Related alumni rows are also removed; sessions/privacy/notifications use ON DELETE CASCADE
    // when the placeholder user is deleted. Explicit deletes keep the cleanup deterministic.
    await connection.execute("DELETE FROM alumni_education WHERE user_id = ?", [target.userId]);
    await connection.execute("DELETE FROM alumni_employment WHERE user_id = ?", [target.userId]);
    await connection.execute("DELETE FROM alumni_organizations WHERE user_id = ?", [target.userId]);
    await connection.execute("DELETE FROM alumni_addresses WHERE user_id = ?", [target.userId]);
    await deleteForUserIfTableExists(connection, "alumni_privacy_settings", target.userId);
    await deleteForUserIfTableExists(connection, "alumni_notification_log", target.userId);
    await connection.execute("DELETE FROM sessions WHERE user_id = ?", [target.userId]);
    await connection.execute("DELETE FROM alumni_profiles WHERE id = ? AND user_id = ?", [target.profileId, target.userId]);
    const [removedUsers] = await connection.execute(
      "DELETE FROM users WHERE id = ? AND role = 'alumni' AND full_name = ? LIMIT 1",
      [target.userId, `${target.firstName} ${target.middleName} ${target.lastName}`.slice(0, 150)],
    );
    if (removedUsers.affectedRows !== 1) {
      await connection.rollback();
      throw new Error(`Refusing to delete user ${target.userId}: identity guard failed.`);
    }
    console.log(`DELETED QA duplicate profile ${target.profileId} / user ${target.userId}.`);
  }

  await connection.commit();
  console.log("QA duplicate cleanup complete.");
} catch (error) {
  console.error("QA duplicate cleanup failed:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  connection.release();
  await pool.end();
}
