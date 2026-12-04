import { randomUUID } from "node:crypto";
import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";

import { requireAdmin } from "./admin.server";
import { getSessionUser } from "./auth.server";
import { getPool } from "./db.server";
import { relativeTime } from "./profile-format";
import { avatarUrlForUser, ensureAvatarSchema } from "./avatar.server";
import { matchesAny, matchesAnyCollege, matchesAnyCourse } from "./multi-filter";
import { COLLEGE_OPTIONS, COURSE_OPTIONS } from "./msu-colleges";
import { EDUCATION_LEVELS } from "./registration.types";
import type {
  AdminChatConversation,
  AdminChatInboxResult,
  AlumniChatResult,
  BroadcastAudience,
  BroadcastAudienceOptions,
  BroadcastFilters,
  BroadcastHistoryItem,
  BroadcastRecipient,
  ChatActionResult,
  ChatAttachment,
  ChatEditVersion,
  ChatMessage,
  ChatMutationResult,
  ChatMode,
  ChatSender,
  ChatStatus,
  OpenAdminAlumniChatResult,
  VerifiedAlumniSearch,
  VerifiedAlumniSearchResult,
} from "./chat.types";

const BOT_NAME = "OARCC Virtual Assistant";
const INITIAL_GREETING = "Thank you for getting in touch with OARCC. How may I help you today?";
const HANDOFF_NOTICE =
  "Connecting you to an OARCC Admin agent... Please send a message to get started.";
const MAX_MESSAGE_LENGTH = 4000;
const MAX_MESSAGE_ATTACHMENTS = 5;
let tablesPromise: Promise<void> | null = null;

/** Create chat tables lazily on API use; same code works against local or Aiven MySQL. */
export function ensureChatTables(): Promise<void> {
  if (!tablesPromise) {
    tablesPromise = (async () => {
      const pool = getPool();
      await pool.query(`
        CREATE TABLE IF NOT EXISTS chat_sessions (
          id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
          alumni_user_id BIGINT UNSIGNED NOT NULL,
          mode ENUM('bot', 'agent', 'agent_active') NOT NULL DEFAULT 'bot',
          status ENUM('open', 'resolved') NOT NULL DEFAULT 'open',
          unread_admin_count INT UNSIGNED NOT NULL DEFAULT 0,
          unread_alumni_count INT UNSIGNED NOT NULL DEFAULT 0,
          last_message_preview VARCHAR(255) NULL,
          updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (id),
          KEY idx_chat_sessions_alumni (alumni_user_id, status, updated_at),
          KEY idx_chat_sessions_inbox (mode, status, updated_at),
          CONSTRAINT fk_chat_sessions_alumni FOREIGN KEY (alumni_user_id)
            REFERENCES users (id) ON DELETE CASCADE
        ) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS chat_messages (
          id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
          session_id BIGINT UNSIGNED NOT NULL,
          sender_type ENUM('alumni', 'bot', 'admin') NOT NULL,
          sender_name VARCHAR(100) NULL,
          message TEXT NOT NULL,
          is_read TINYINT(1) NOT NULL DEFAULT 0,
          is_deleted TINYINT(1) NOT NULL DEFAULT 0,
          is_edited TINYINT(1) NOT NULL DEFAULT 0,
          edit_history JSON NULL,
          attachments_json JSON NULL,
          is_announcement TINYINT(1) NOT NULL DEFAULT 0,
          broadcast_id VARCHAR(64) NULL,
          broadcast_filter_summary VARCHAR(500) NULL,
          broadcast_filters_json JSON NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (id),
          KEY idx_chat_messages_session (session_id, id),
          KEY idx_chat_messages_unread (session_id, sender_type, is_read),
          KEY idx_chat_messages_broadcast (broadcast_id),
          CONSTRAINT fk_chat_messages_session FOREIGN KEY (session_id)
            REFERENCES chat_sessions (id) ON DELETE CASCADE
        ) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci
      `);
      await pool.query(
        `ALTER TABLE chat_sessions
           MODIFY COLUMN mode ENUM('bot', 'agent', 'agent_active') NOT NULL DEFAULT 'bot'`,
      );
      const [columns] = await pool.query<Array<RowDataPacket & { COLUMN_NAME: string }>>(
        `SELECT COLUMN_NAME
           FROM INFORMATION_SCHEMA.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE()
            AND TABLE_NAME = 'chat_messages'
            AND COLUMN_NAME IN ('is_deleted', 'is_edited', 'edit_history', 'attachments_json', 'is_announcement', 'broadcast_id', 'broadcast_filter_summary', 'broadcast_filters_json')`,
      );
      const existingColumns = new Set(columns.map((column) => column.COLUMN_NAME));
      const editColumns = [
        ["is_deleted", "TINYINT(1) NOT NULL DEFAULT 0"],
        ["is_edited", "TINYINT(1) NOT NULL DEFAULT 0"],
        ["edit_history", "JSON NULL"],
        ["attachments_json", "JSON NULL"],
        ["is_announcement", "TINYINT(1) NOT NULL DEFAULT 0"],
        ["broadcast_id", "VARCHAR(64) NULL"],
        ["broadcast_filter_summary", "VARCHAR(500) NULL"],
        ["broadcast_filters_json", "JSON NULL"],
      ] as const;
      for (const [name, definition] of editColumns) {
        if (existingColumns.has(name)) continue;
        try {
          await pool.query(`ALTER TABLE chat_messages ADD COLUMN ${name} ${definition}`);
        } catch (error) {
          if ((error as { code?: string }).code !== "ER_DUP_FIELDNAME") throw error;
        }
      }
    })().catch((error) => {
      tablesPromise = null;
      throw error;
    });
  }
  return tablesPromise;
}

type SessionRow = RowDataPacket & {
  id: number;
  alumni_user_id: number;
  mode: ChatMode;
  status: ChatStatus;
  unread_admin_count: number;
  unread_alumni_count: number;
  last_message_preview: string | null;
  updated_at: Date | string;
};

type MessageRow = RowDataPacket & {
  id: number;
  sender_type: ChatSender;
  sender_name: string | null;
  message: string;
  is_read: number | boolean;
  is_deleted: number | boolean;
  is_edited: number | boolean;
  edit_history: string | ChatEditVersion[] | null;
  attachments_json: string | ChatAttachment[] | null;
  is_announcement: number | boolean;
  broadcast_id: string | null;
  broadcast_filter_summary: string | null;
  broadcast_filters_json: string | BroadcastFilters | null;
  created_at: Date | string;
};

type EditableMessageRow = MessageRow & {
  session_id: number;
  alumni_user_id: number;
};

type InboxRow = SessionRow & {
  alumni_name: string | null;
  email: string;
  course: string | null;
  batch_year: number | null;
  batch_grad_year: number | string | null;
  has_avatar: number | boolean;
  avatar_updated_at: Date | string | null;
};

function asDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function parseEditHistory(value: MessageRow["edit_history"]): ChatEditVersion[] {
  if (!value) return [];
  let history: unknown = value;
  if (typeof value === "string") {
    try {
      history = JSON.parse(value) as unknown;
    } catch {
      return [];
    }
  }
  if (!Array.isArray(history)) return [];
  return history.flatMap((entry): ChatEditVersion[] => {
    if (typeof entry === "string") return [{ message: entry, editedAt: "" }];
    if (
      entry &&
      typeof entry === "object" &&
      "message" in entry &&
      typeof entry.message === "string"
    ) {
      return [
        {
          message: entry.message,
          editedAt: "editedAt" in entry && typeof entry.editedAt === "string" ? entry.editedAt : "",
        },
      ];
    }
    return [];
  });
}

function parseAttachments(value: MessageRow["attachments_json"]): ChatAttachment[] {
  if (!value) return [];
  let parsed: unknown = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value) as unknown;
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((entry): ChatAttachment[] => {
    if (!entry || typeof entry !== "object") return [];
    const attachment = entry as Record<string, unknown>;
    if (
      typeof attachment.url !== "string" ||
      typeof attachment.name !== "string" ||
      (attachment.type !== "image" && attachment.type !== "file") ||
      typeof attachment.mimeType !== "string" ||
      typeof attachment.size !== "number"
    )
      return [];
    return [
      {
        url: attachment.url,
        name: attachment.name,
        type: attachment.type,
        mimeType: attachment.mimeType,
        size: attachment.size,
      },
    ];
  });
}

function parseBroadcastFilters(value: MessageRow["broadcast_filters_json"]): BroadcastFilters | null {
  if (!value) return null;
  let parsed: unknown = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value) as unknown;
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== "object") return null;
  const filters = parsed as Record<string, unknown>;
  const asStringArray = (input: unknown): string[] =>
    Array.isArray(input) ? input.filter((item): item is string => typeof item === "string") : [];
  return {
    colleges: asStringArray(filters.colleges),
    courses: asStringArray(filters.courses),
    batchYears: asStringArray(filters.batchYears),
    educationLevels: asStringArray(filters.educationLevels),
  };
}

function sanitizeAttachments(input: ChatAttachment[] | undefined): ChatAttachment[] {
  const valid = (input ?? []).filter(
    (attachment) =>
      attachment &&
      typeof attachment.url === "string" &&
      attachment.url.length > 0 &&
      typeof attachment.name === "string" &&
      (attachment.type === "image" || attachment.type === "file") &&
      typeof attachment.mimeType === "string" &&
      Number.isFinite(attachment.size) &&
      attachment.size >= 0,
  );
  // Strict limit of 5 images per send; documents are counted separately (max 10MB each).
  const result: ChatAttachment[] = [];
  let imageCount = 0;
  for (const attachment of valid) {
    if (attachment.type === "image") {
      if (imageCount >= MAX_MESSAGE_ATTACHMENTS) continue;
      imageCount += 1;
    }
    result.push(attachment);
  }
  return result;
}

function messagePreview(message: string, attachments: ChatAttachment[]): string {
  const text = message.trim();
  if (text) return text.slice(0, 255);
  if (attachments.length > 0)
    return `Sent ${attachments.length} attachment${attachments.length === 1 ? "" : "s"}`;
  return "";
}

function toMessage(row: MessageRow): ChatMessage {
  const date = asDate(row.created_at);
  return {
    id: Number(row.id),
    senderType: row.sender_type,
    senderName: row.sender_name,
    message: row.message,
    isRead: row.is_read === 1 || row.is_read === true,
    isEdited: row.is_edited === 1 || row.is_edited === true,
    isDeleted: row.is_deleted === 1 || row.is_deleted === true,
    editHistory: parseEditHistory(row.edit_history),
    attachments: parseAttachments(row.attachments_json),
    isAnnouncement: row.is_announcement === 1 || row.is_announcement === true,
    broadcastId: row.broadcast_id ?? null,
    broadcastFilterSummary: row.broadcast_filter_summary ?? null,
    broadcastFilters: parseBroadcastFilters(row.broadcast_filters_json),
    createdAt: Number.isNaN(date.getTime()) ? "" : date.toISOString(),
    timeLabel: relativeTime(date),
  };
}

function conversationFromRow(row: InboxRow): AdminChatConversation {
  const date = asDate(row.updated_at);
  const yearValue = row.batch_grad_year ?? row.batch_year;
  const year = yearValue === null ? "-" : String(Number(yearValue));
  return {
    id: Number(row.id),
    alumniUserId: Number(row.alumni_user_id),
    alumniName: row.alumni_name?.trim() || row.email,
    avatarUrl: avatarUrlForUser(row.alumni_user_id, row.has_avatar, row.avatar_updated_at),
    course: row.course?.trim() || "Course not provided",
    batch: year,
    mode: row.mode,
    status: row.status,
    unreadAdminCount: Number(row.unread_admin_count ?? 0),
    lastMessagePreview: row.last_message_preview?.trim() || "No messages yet",
    updatedAt: Number.isNaN(date.getTime()) ? "" : date.toISOString(),
    updatedLabel: relativeTime(date),
  };
}

async function listMessages(sessionId: number): Promise<ChatMessage[]> {
  const [rows] = await getPool().execute<MessageRow[]>(
    `SELECT id, sender_type, sender_name, message, is_read,
            is_deleted, is_edited, edit_history, attachments_json,
            is_announcement, broadcast_id, broadcast_filter_summary, broadcast_filters_json, created_at
       FROM chat_messages
      WHERE session_id = ?
      ORDER BY id ASC
      LIMIT 500`,
    [sessionId],
  );
  return rows.map(toMessage);
}

async function getOrCreateOpenSession(alumniUserId: number): Promise<SessionRow> {
  const pool = getPool();
  const [rows] = await pool.execute<SessionRow[]>(
    `SELECT id, alumni_user_id, mode, status, unread_admin_count, unread_alumni_count,
            last_message_preview, updated_at
       FROM chat_sessions
      WHERE alumni_user_id = ? AND status = 'open'
      ORDER BY updated_at DESC, id DESC
      LIMIT 1`,
    [alumniUserId],
  );
  if (rows[0]) return rows[0];

  const [insert] = await pool.execute<ResultSetHeader>(
    `INSERT INTO chat_sessions (alumni_user_id, mode, status, last_message_preview)
     VALUES (?, 'bot', 'open', ?)`,
    [alumniUserId, INITIAL_GREETING],
  );
  const sessionId = Number(insert.insertId);
  await pool.execute(
    `INSERT INTO chat_messages (session_id, sender_type, sender_name, message, is_read)
     VALUES (?, 'bot', ?, ?, 1)`,
    [sessionId, BOT_NAME, INITIAL_GREETING],
  );
  const [created] = await pool.execute<SessionRow[]>(
    `SELECT id, alumni_user_id, mode, status, unread_admin_count, unread_alumni_count,
            last_message_preview, updated_at
       FROM chat_sessions WHERE id = ? LIMIT 1`,
    [sessionId],
  );
  if (!created[0]) throw new Error("Could not create a support chat session.");
  return created[0];
}

/** Unread admin replies for the logged-in alumnus; used by the floating chat badge. */
export async function getAlumniChatUnreadCount(): Promise<number> {
  const user = await getSessionUser();
  if (!user || user.role !== "alumni") return 0;
  try {
    await ensureChatTables();
    const [[row]] = await getPool().query<Array<RowDataPacket & { total: number }>>(
      `SELECT COUNT(*) AS total
         FROM chat_messages m
         JOIN chat_sessions s ON s.id = m.session_id
        WHERE s.alumni_user_id = ?
          AND m.sender_type = 'admin'
          AND m.is_read = 0
          AND m.is_deleted = 0`,
      [user.id],
    );
    return Number(row?.total ?? 0);
  } catch (error) {
    console.error("[chat] Alumni unread count failed:", error);
    return 0;
  }
}

/** Initial thread fetch also marks admin replies as read by the alumnus. */
export async function getAlumniChatThread(): Promise<AlumniChatResult> {
  const user = await getSessionUser();
  if (!user || user.role !== "alumni")
    return { ok: false, message: "Sign in with an alumni account to use OARCC chat." };
  try {
    await ensureChatTables();
    const session = await getOrCreateOpenSession(user.id);
    await getPool().execute(
      `UPDATE chat_messages SET is_read = 1
        WHERE session_id = ? AND sender_type IN ('admin', 'bot')`,
      [session.id],
    );
    await getPool().execute(`UPDATE chat_sessions SET unread_alumni_count = 0 WHERE id = ?`, [
      session.id,
    ]);
    return {
      ok: true,
      session: {
        id: Number(session.id),
        mode: session.mode,
        status: session.status,
        messages: await listMessages(Number(session.id)),
      },
    };
  } catch (error) {
    console.error("[chat] Alumni thread load failed:", error);
    return { ok: false, message: "OARCC chat is unavailable right now. Please try again." };
  }
}

function botAnswer(message: string): string {
  const normalized = message.toLowerCase();
  if (normalized.includes("verified") || normalized.includes("verification")) {
    return "Register or sign in to your alumni account, complete your profile, and submit it for OARCC verification. You can check your verification status on your Dashboard.";
  }
  if (
    normalized.includes("employment") ||
    normalized.includes("map pin") ||
    normalized.includes("workplace")
  ) {
    return "Sign in and update your Employment History and Present Address. To manage whether your pin is visible, visit Privacy & Settings and save your GIS preferences.";
  }
  if (
    normalized.includes("job") ||
    normalized.includes("career") ||
    normalized.includes("hiring") ||
    normalized.includes("opportunit") ||
    normalized.includes("vacanc") ||
    normalized.includes("work")
  ) {
    return 'You can browse verified career opportunities and hiring announcements from OARCC partner employers in the Job Offerings tab on your Alumni Dashboard or under Latest Posts. To get notified when roles match your degree, go to Privacy & Settings and turn on "New job offerings matching my course".';
  }
  if (
    normalized.includes("organization") ||
    normalized.includes("chapter") ||
    normalized.includes("affiliation") ||
    normalized.includes("group")
  ) {
    return "To add or update your alumni chapter, batch group, or professional affiliation, open the Organization tab in your Alumni Dashboard sidebar. Enter your organization name, role/position, and chapter details, then click Save so your profile stays connected with fellow MSU graduates.";
  }
  if (normalized.includes("id") || normalized.includes("certificate")) {
    return "For an Alumni ID or certificate request, please contact the OARCC office with your full name, course, and graduation year. An OARCC agent can help with the current requirements.";
  }
  if (
    normalized.includes("hours") ||
    normalized.includes("location") ||
    normalized.includes("office")
  ) {
    return "The Office of Alumni Relations and Career Center (OARCC) is on the MSU Main Campus in Marawi City. Please contact the office directly to confirm current office hours.";
  }
  return "I can help with job postings and career opportunities, alumni organizations and chapters, Alumni ID or certificates, and OARCC office information. Choose a quick question or chat with an OARCC agent for more help.";
}

export async function sendAlumniChatMessage(
  messageInput: string,
  attachmentsInput: ChatAttachment[] = [],
): Promise<AlumniChatResult> {
  const user = await getSessionUser();
  if (!user || user.role !== "alumni")
    return { ok: false, message: "Sign in with an alumni account to use OARCC chat." };
  const message = (messageInput ?? "").trim().slice(0, MAX_MESSAGE_LENGTH);
  const attachments = sanitizeAttachments(attachmentsInput);
  if (!message && attachments.length === 0)
    return { ok: false, message: "Type a message or attach a file first." };

  try {
    await ensureChatTables();
    const session = await getOrCreateOpenSession(user.id);
    const pool = getPool();
    await pool.execute(
      `INSERT INTO chat_messages
         (session_id, sender_type, sender_name, message, is_read, attachments_json)
       VALUES (?, 'alumni', ?, ?, 0, ?)`,
      [
        session.id,
        user.fullName ?? user.email,
        message,
        attachments.length > 0 ? JSON.stringify(attachments) : null,
      ],
    );
    const preview = messagePreview(message, attachments);
    if (session.mode !== "bot") {
      await pool.execute(
        `UPDATE chat_sessions
            SET unread_admin_count = unread_admin_count + 1,
                last_message_preview = ?
          WHERE id = ?`,
        [preview, session.id],
      );
    } else {
      const answer = botAnswer(message);
      await pool.execute(
        `INSERT INTO chat_messages (session_id, sender_type, sender_name, message, is_read)
         VALUES (?, 'bot', ?, ?, 1)`,
        [session.id, BOT_NAME, answer],
      );
      await pool.execute(`UPDATE chat_sessions SET last_message_preview = ? WHERE id = ?`, [
        answer.slice(0, 255),
        session.id,
      ]);
    }
    return getAlumniChatThread();
  } catch (error) {
    console.error("[chat] Alumni message failed:", error);
    return { ok: false, message: "Your message could not be sent. Please try again." };
  }
}

export async function handoffAlumniChatToAgent(): Promise<AlumniChatResult> {
  const user = await getSessionUser();
  if (!user || user.role !== "alumni")
    return { ok: false, message: "Sign in with an alumni account to use OARCC chat." };
  try {
    await ensureChatTables();
    const session = await getOrCreateOpenSession(user.id);
    const pool = getPool();
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [sessionRows] = await connection.execute<SessionRow[]>(
        `SELECT id, alumni_user_id, mode, status, unread_admin_count, unread_alumni_count,
                last_message_preview, updated_at
           FROM chat_sessions WHERE id = ? FOR UPDATE`,
        [session.id],
      );
      const currentSession = sessionRows[0];
      if (!currentSession) {
        await connection.rollback();
        return { ok: false, message: "That conversation could not be found." };
      }
      if (currentSession.mode === "bot") {
        await connection.execute(
          `UPDATE chat_sessions
              SET mode = 'agent', status = 'open', last_message_preview = ?
            WHERE id = ?`,
          [HANDOFF_NOTICE, session.id],
        );
        await connection.execute(
          `INSERT INTO chat_messages (session_id, sender_type, sender_name, message, is_read)
           VALUES (?, 'bot', ?, ?, 1)`,
          [session.id, BOT_NAME, HANDOFF_NOTICE],
        );
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    return getAlumniChatThread();
  } catch (error) {
    console.error("[chat] Agent handoff failed:", error);
    return { ok: false, message: "We could not connect you to an OARCC agent. Please try again." };
  }
}

/** Head and Standard Admins may access inbox data; Viewer Admins are denied. */
export async function getAdminChatInbox(): Promise<AdminChatInboxResult> {
  const access = await requireAdmin("standard");
  if (!access.ok) return { ok: false, message: access.message };
  try {
    await ensureChatTables();
    await ensureAvatarSchema();
    const [rows] = await getPool().query<InboxRow[]>(`
      SELECT s.id, s.alumni_user_id, s.mode, s.status,
             s.unread_admin_count, s.unread_alumni_count,
             s.last_message_preview, s.updated_at,
             u.email, u.full_name AS alumni_name,
              p.course, p.batch_year,
              (p.avatar_data IS NOT NULL) AS has_avatar, p.avatar_updated_at,
             (SELECT YEAR(edu.graduated_on)
                FROM alumni_education edu
               WHERE edu.user_id = s.alumni_user_id
                 AND edu.level = 'Baccalaureate Degree'
                 AND edu.graduated_on IS NOT NULL
               ORDER BY edu.graduated_on DESC LIMIT 1) AS batch_grad_year
        FROM chat_sessions s
        JOIN users u ON u.id = s.alumni_user_id AND COALESCE(u.is_deleted, 0) = 0
        LEFT JOIN alumni_profiles p ON p.user_id = s.alumni_user_id
       WHERE EXISTS (
               SELECT 1 FROM chat_messages m
                WHERE m.session_id = s.id
             )
       ORDER BY s.updated_at DESC, s.id DESC
       LIMIT 500
    `);
    const conversations = rows.map(conversationFromRow);
    return {
      ok: true,
      conversations,
      unreadTotal: conversations.reduce((total, item) => total + item.unreadAdminCount, 0),
    };
  } catch (error) {
    console.error("[chat] Admin inbox load failed:", error);
    return { ok: false, message: "Messages could not be loaded right now." };
  }
}

export async function getAdminChatUnreadCount(): Promise<number> {
  const access = await requireAdmin("standard");
  if (!access.ok) return 0;
  try {
    await ensureChatTables();
    const [[row]] = await getPool().query<Array<RowDataPacket & { total: number }>>(
      `SELECT COALESCE(SUM(unread_admin_count), 0) AS total
         FROM chat_sessions
        WHERE mode IN ('agent', 'agent_active') OR EXISTS (
          SELECT 1 FROM chat_messages m
           WHERE m.session_id = chat_sessions.id AND m.sender_type = 'alumni'
        )`,
    );
    return Number(row?.total ?? 0);
  } catch (error) {
    console.error("[chat] Unread count failed:", error);
    return 0;
  }
}

export async function getAdminChatThread(sessionId: number): Promise<AlumniChatResult> {
  const access = await requireAdmin("standard");
  if (!access.ok) return { ok: false, message: access.message };
  if (!Number.isInteger(sessionId) || sessionId <= 0)
    return { ok: false, message: "Invalid support conversation." };
  try {
    await ensureChatTables();
    const pool = getPool();
    const [rows] = await pool.execute<SessionRow[]>(
      `SELECT id, alumni_user_id, mode, status, unread_admin_count, unread_alumni_count,
              last_message_preview, updated_at
         FROM chat_sessions s
        WHERE id = ?
          AND (mode IN ('agent', 'agent_active') OR EXISTS (
            SELECT 1 FROM chat_messages m
             WHERE m.session_id = s.id AND m.sender_type = 'alumni'
          ))
        LIMIT 1`,
      [sessionId],
    );
    const session = rows[0];
    if (!session) return { ok: false, message: "That conversation could not be found." };
    await pool.execute(
      `UPDATE chat_messages SET is_read = 1
        WHERE session_id = ? AND sender_type = 'alumni'`,
      [sessionId],
    );
    await pool.execute(`UPDATE chat_sessions SET unread_admin_count = 0 WHERE id = ?`, [sessionId]);
    return {
      ok: true,
      session: {
        id: Number(session.id),
        mode: session.mode,
        status: session.status,
        messages: await listMessages(sessionId),
      },
    };
  } catch (error) {
    console.error("[chat] Admin thread load failed:", error);
    return { ok: false, message: "The conversation could not be loaded right now." };
  }
}

export async function sendAdminChatMessage(
  sessionId: number,
  messageInput: string,
  attachmentsInput: ChatAttachment[] = [],
): Promise<ChatActionResult> {
  const access = await requireAdmin("standard");
  if (!access.ok) return { ok: false, message: access.message };
  const message = (messageInput ?? "").trim().slice(0, MAX_MESSAGE_LENGTH);
  const attachments = sanitizeAttachments(attachmentsInput);
  if (!Number.isInteger(sessionId) || sessionId <= 0 || (!message && attachments.length === 0))
    return { ok: false, message: "Choose a conversation and enter a message or attachment." };
  try {
    await ensureChatTables();
    const pool = getPool();
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [sessionRows] = await connection.execute<SessionRow[]>(
        `SELECT id, alumni_user_id, mode, status, unread_admin_count, unread_alumni_count,
                last_message_preview, updated_at
           FROM chat_sessions WHERE id = ? FOR UPDATE`,
        [sessionId],
      );
      if (!sessionRows[0]) {
        await connection.rollback();
        return { ok: false, message: "That conversation could not be found." };
      }

      await connection.execute(
        `INSERT INTO chat_messages
           (session_id, sender_type, sender_name, message, is_read, attachments_json)
         VALUES (?, 'admin', ?, ?, 0, ?)`,
        [
          sessionId,
          access.admin.fullName ?? access.admin.email,
          message,
          attachments.length > 0 ? JSON.stringify(attachments) : null,
        ],
      );
      // Human admin is active: keep Chatbot AI silent until explicitly handed back.
      await connection.execute(
        `UPDATE chat_sessions
            SET mode = 'agent_active', status = 'open', unread_alumni_count = unread_alumni_count + 1,
                last_message_preview = ?
          WHERE id = ?`,
        [messagePreview(message, attachments), sessionId],
      );
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    return { ok: true, message: "Reply sent." };
  } catch (error) {
    console.error("[chat] Admin reply failed:", error);
    return { ok: false, message: "Your reply could not be sent. Please try again." };
  }
}

export async function returnAdminChatToBot(sessionId: number): Promise<ChatActionResult> {
  const access = await requireAdmin("standard");
  if (!access.ok) return { ok: false, message: access.message };
  if (!Number.isInteger(sessionId) || sessionId <= 0)
    return { ok: false, message: "Invalid support conversation." };
  const notice =
    "Returned to OARCC Virtual Assistant. The chatbot will resume automated replies for the next message.";
  try {
    await ensureChatTables();
    const pool = getPool();
    const [sessionRows] = await pool.execute<SessionRow[]>(
      `SELECT id FROM chat_sessions WHERE id = ? LIMIT 1`,
      [sessionId],
    );
    if (!sessionRows[0]) return { ok: false, message: "That conversation could not be found." };
    await pool.execute(`INSERT INTO chat_messages (session_id, sender_type, sender_name, message, is_read)
       VALUES (?, 'bot', ?, ?, 1)`, [sessionId, BOT_NAME, notice]);
    await pool.execute(
      `UPDATE chat_sessions
          SET mode = 'bot', status = 'open', last_message_preview = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?`,
      [notice.slice(0, 255), sessionId],
    );
    return { ok: true, message: "Returned to Chatbot AI." };
  } catch (error) {
    console.error("[chat] Return to bot failed:", error);
    return { ok: false, message: "Could not return this conversation to Chatbot AI." };
  }
}

type ChatMessageActor = { senderType: "alumni"; alumniUserId: number } | { senderType: "admin" };

async function getChatMessageActor(): Promise<
  { ok: true; actor: ChatMessageActor } | { ok: false; message: string; status: 401 | 403 }
> {
  const user = await getSessionUser();
  if (!user) {
    return { ok: false, status: 401, message: "Sign in to manage your chat messages." };
  }
  if (user.role === "alumni") {
    return { ok: true, actor: { senderType: "alumni", alumniUserId: user.id } };
  }
  const access = await requireAdmin("standard");
  if (!access.ok) return { ok: false, status: 403, message: access.message };
  return { ok: true, actor: { senderType: "admin" } };
}

async function mutateChatMessage(
  messageId: number,
  action: "edit" | "delete",
  messageInput?: string,
): Promise<ChatMutationResult> {
  const authorization = await getChatMessageActor();
  if (!authorization.ok) return authorization;
  if (!Number.isSafeInteger(messageId) || messageId <= 0) {
    return { ok: false, status: 400, message: "Invalid chat message." };
  }

  const message = (messageInput ?? "").trim().slice(0, MAX_MESSAGE_LENGTH);
  if (action === "edit" && !message) {
    return { ok: false, status: 400, message: "A message cannot be empty." };
  }

  let connection: PoolConnection | null = null;
  try {
    await ensureChatTables();
    connection = await getPool().getConnection();
    await connection.beginTransaction();
    const [rows] = await connection.execute<EditableMessageRow[]>(
      `SELECT m.id, m.session_id, m.sender_type, m.sender_name, m.message,
              m.is_read, m.is_deleted, m.is_edited, m.edit_history, m.created_at,
              s.alumni_user_id
         FROM chat_messages m
         JOIN chat_sessions s ON s.id = m.session_id
        WHERE m.id = ?
        LIMIT 1
        FOR UPDATE`,
      [messageId],
    );
    const row = rows[0];
    if (!row || row.is_deleted === 1 || row.is_deleted === true) {
      await connection.rollback();
      return { ok: false, status: 404, message: "That message could not be found." };
    }
    const actor = authorization.actor;
    const isOwner =
      row.sender_type === actor.senderType &&
      (actor.senderType !== "alumni" || Number(row.alumni_user_id) === actor.alumniUserId);
    if (!isOwner || row.sender_type === "bot") {
      await connection.rollback();
      return { ok: false, status: 404, message: "That message could not be found." };
    }

    if (action === "edit") {
      const history = parseEditHistory(row.edit_history);
      history.push({ message: row.message, editedAt: new Date().toISOString() });
      await connection.execute(
        `UPDATE chat_messages
            SET message = ?, is_edited = 1, edit_history = ?
          WHERE id = ?`,
        [message, JSON.stringify(history), messageId],
      );
    } else {
      await connection.execute(
        `UPDATE chat_messages
            SET message = '', is_deleted = 1, is_edited = 0, edit_history = NULL
          WHERE id = ?`,
        [messageId],
      );
    }

    const [[latest]] = await connection.execute<
      Array<RowDataPacket & { latest_id: number | null }>
    >(`SELECT MAX(id) AS latest_id FROM chat_messages WHERE session_id = ?`, [row.session_id]);
    if (Number(latest?.latest_id) === Number(row.id)) {
      await connection.execute(
        `UPDATE chat_sessions
            SET last_message_preview = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ?`,
        [action === "delete" ? "Message deleted" : message.slice(0, 255), row.session_id],
      );
    } else {
      await connection.execute(
        `UPDATE chat_sessions SET updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [row.session_id],
      );
    }
    await connection.commit();
    return {
      ok: true,
      message: action === "edit" ? "Message edited." : "Message deleted.",
    };
  } catch (error) {
    if (connection) await connection.rollback();
    console.error(`[chat] Message ${action} failed:`, error);
    return {
      ok: false,
      status: 500,
      message:
        action === "edit"
          ? "The message could not be updated."
          : "The message could not be deleted.",
    };
  } finally {
    connection?.release();
  }
}

export function editChatMessage(messageId: number, message: string): Promise<ChatMutationResult> {
  return mutateChatMessage(messageId, "edit", message);
}

export function deleteChatMessage(messageId: number): Promise<ChatMutationResult> {
  return mutateChatMessage(messageId, "delete");
}

export const emptyBroadcastFilters = (): BroadcastFilters => ({
  colleges: [],
  courses: [],
  batchYears: [],
  educationLevels: [],
});

function sanitizeBroadcastFilters(input: BroadcastFilters | undefined): BroadcastFilters {
  const filters = input ?? emptyBroadcastFilters();
  const clean = (values: string[] | undefined): string[] =>
    (values ?? []).filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  return {
    colleges: clean(filters.colleges),
    courses: clean(filters.courses),
    batchYears: clean(filters.batchYears),
    educationLevels: clean(filters.educationLevels),
  };
}

function buildFilterSummary(filters: BroadcastFilters, count: number): { filterSummary: string; label: string } {
  const parts: string[] = [];
  if (filters.colleges.length > 0) parts.push(`Colleges: ${filters.colleges.join(", ")}`);
  if (filters.courses.length > 0) parts.push(`Courses: ${filters.courses.join(", ")}`);
  if (filters.batchYears.length > 0) parts.push(`Batches: ${filters.batchYears.join(", ")}`);
  if (filters.educationLevels.length > 0) parts.push(`Education: ${filters.educationLevels.join(", ")}`);
  if (parts.length === 0) {
    return {
      filterSummary: `All Verified Alumni (${count.toLocaleString()})`,
      label: `All Verified Alumni (${count.toLocaleString()})`,
    };
  }
  const summary = `${parts.join(" | ")} (${count.toLocaleString()} matching alumni)`;
  return { filterSummary: summary, label: `${count.toLocaleString()} matching alumni` };
}

type BroadcastEducationRow = RowDataPacket & {
  user_id: number;
  level: string | null;
  degree: string | null;
  college: string | null;
  school: string | null;
  graduated_on: Date | string | null;
};

type BroadcastUserRow = RowDataPacket & {
  id: number;
  full_name: string | null;
  email: string;
  batch_year: number | string | null;
  course: string | null;
  college: string | null;
  verification_status: string | null;
};

function yearOf(value: Date | string | null): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  const year = date.getUTCFullYear();
  return Number.isNaN(year) ? null : String(year);
}

function educationMatches(row: BroadcastEducationRow, filters: BroadcastFilters, batchYears: string[]): boolean {
  const college = row.college ?? row.school ?? "";
  const course = row.degree ?? "";
  const level = row.level ?? "";
  const rowBatches = [yearOf(row.graduated_on), ...batchYears].filter((value): value is string => Boolean(value));
  return (
    matchesAnyCollege(college, filters.colleges) &&
    matchesAnyCourse(course, filters.courses) &&
    matchesAny(level, filters.educationLevels) &&
    matchesAnyBatch(rowBatches, filters.batchYears)
  );
}

function matchesAnyBatch(values: string[], selected: string[]): boolean {
  if (selected.length === 0) return true;
  return selected.some((item) => values.includes(item));
}

type VerifiedAlumniDataset = {
  users: BroadcastUserRow[];
  eduByUser: Map<number, BroadcastEducationRow[]>;
};

/**
 * Entire verified alumni database: users + alumni_profiles + alumni_education
 * (same tables/columns as /admin/alumni and /admin/reports). Never restricted
 * to alumni who already have chat_sessions / chat_messages rows. Verified
 * active alumni: users.role='alumni' + users.is_active + not deleted +
 * alumni_profiles.verification_status='verified' + alumni_profiles not deleted.
 */
async function loadVerifiedAlumniDataset(pool: ReturnType<typeof getPool>): Promise<VerifiedAlumniDataset> {
  const [users] = await pool.query<BroadcastUserRow[]>(
    `SELECT u.id, u.full_name, u.email, u.is_active,
            p.batch_year, p.course, p.college, p.verification_status
       FROM users u
       JOIN alumni_profiles p ON p.user_id = u.id
      WHERE u.role = 'alumni'
        AND COALESCE(u.is_active, 1) = 1
        AND COALESCE(u.is_deleted, 0) = 0
        AND COALESCE(p.is_deleted, 0) = 0
        AND p.verification_status = 'verified'`,
  );
  const eduByUser = new Map<number, BroadcastEducationRow[]>();
  if (users.length === 0) return { users, eduByUser };
  const ids = users.map((user) => Number(user.id));
  const placeholders = ids.map(() => "?").join(",");
  const [education] = await pool.query<BroadcastEducationRow[]>(
    `SELECT user_id, level, degree, college, school, graduated_on
       FROM alumni_education
      WHERE user_id IN (${placeholders})`,
    ids,
  );
  for (const row of education) {
    const key = Number(row.user_id);
    const list = eduByUser.get(key) ?? [];
    list.push(row);
    eduByUser.set(key, list);
  }
  return { users, eduByUser };
}

function profileBatchesOf(user: BroadcastUserRow): string[] {
  return user.batch_year ? [String(Number(user.batch_year))] : [];
}

function matchesBroadcastFilters(
  user: BroadcastUserRow,
  rows: BroadcastEducationRow[],
  filters: BroadcastFilters,
): boolean {
  const profileBatches = profileBatchesOf(user);
  const rowBatches = rows.flatMap((row) => (yearOf(row.graduated_on) ? [yearOf(row.graduated_on)!] : []));
  const batchYears = [...profileBatches, ...rowBatches];
  const batchOk = matchesAnyBatch(batchYears, filters.batchYears);
  const hasEducationFilters =
    filters.colleges.length > 0 ||
    filters.courses.length > 0 ||
    filters.educationLevels.length > 0;

  // Profile-only fallback for users without a separate alumni_education row.
  const synthetic: BroadcastEducationRow = {
    constructor: { name: "RowDataPacket" },
    user_id: Number(user.id),
    level: null,
    degree: user.course ?? null,
    college: user.college ?? null,
    school: null,
    graduated_on: null,
  };
  const candidateRows = rows.length > 0 ? rows : [synthetic];
  return batchOk && (!hasEducationFilters || candidateRows.some((row) => educationMatches(row, filters, profileBatches)));
}

function matchingFromDataset(dataset: VerifiedAlumniDataset, filters: BroadcastFilters): BroadcastUserRow[] {
  return dataset.users.filter((user) =>
    matchesBroadcastFilters(user, dataset.eduByUser.get(Number(user.id)) ?? [], filters),
  );
}

async function matchingBroadcastRecipients(filters: BroadcastFilters): Promise<BroadcastUserRow[]> {
  const pool = getPool();
  const dataset = await loadVerifiedAlumniDataset(pool);
  return matchingFromDataset(dataset, filters);
}

export async function getBroadcastAudience(filtersInput?: BroadcastFilters): Promise<BroadcastAudience> {
  const access = await requireAdmin("standard");
  const filters = sanitizeBroadcastFilters(filtersInput);
  if (!access.ok) {
    return { count: 0, totalVerifiedAlumni: 0, filterSummary: "All Verified Alumni (0)", label: "All Verified Alumni (0)" };
  }
  try {
    await ensureChatTables();
    const dataset = await loadVerifiedAlumniDataset(getPool());
    const totalVerifiedAlumni = dataset.users.length;
    const recipients = matchingFromDataset(dataset, filters);
    const { filterSummary, label } = buildFilterSummary(filters, recipients.length);
    return { count: recipients.length, totalVerifiedAlumni, filterSummary, label };
  } catch (error) {
    console.error("[chat] Broadcast audience count failed:", error);
    return { count: 0, totalVerifiedAlumni: 0, filterSummary: "All Verified Alumni (0)", label: "All Verified Alumni (0)" };
  }
}

export async function getBroadcastAudienceOptions(filtersInput?: BroadcastFilters): Promise<BroadcastAudienceOptions> {
  const access = await requireAdmin("standard");
  const filters = sanitizeBroadcastFilters(filtersInput);
  const empty: BroadcastAudienceOptions = {
    colleges: [...COLLEGE_OPTIONS],
    courses: [...COURSE_OPTIONS],
    batchYears: [],
    educationLevels: [...EDUCATION_LEVELS],
    totalVerifiedAlumni: 0,
  };
  if (!access.ok) return empty;
  try {
    await ensureChatTables();
    const pool = getPool();

    // Load the entire verified alumni database once; cascade in memory.
    const dataset = await loadVerifiedAlumniDataset(pool);
    const totalVerifiedAlumni = dataset.users.length;
    const e = emptyBroadcastFilters();

    // Real, distinct values across the whole verified alumni database.
    const collegeSet = new Set<string>(COLLEGE_OPTIONS);
    const courseAll = new Set<string>();
    const batchAll = new Set<string>();
    const levelAll = new Set<string>(EDUCATION_LEVELS);

    for (const user of dataset.users) {
      if (user.course?.trim()) courseAll.add(user.course.trim());
      if (user.college?.trim()) collegeSet.add(user.college.trim());
      for (const year of profileBatchesOf(user)) batchAll.add(year);
      const rows = dataset.eduByUser.get(Number(user.id)) ?? [];
      if (rows.length === 0) {
        // Profile-only fallback mirrors matching logic.
        // (course already added above; college already added above)
      }
      for (const row of rows) {
        const college = (row.college ?? row.school)?.trim();
        if (college) collegeSet.add(college);
        if (row.degree?.trim()) courseAll.add(row.degree.trim());
        const year = yearOf(row.graduated_on);
        if (year) batchAll.add(year);
        if (row.level?.trim()) levelAll.add(row.level.trim());
      }
    }

    const sorted = (set: Set<string>) => [...set].sort((a, b) => a.localeCompare(b));

    // ---- Cross-filter cascading (downstream only, self excluded) ----------
    // Batches + Colleges narrow Courses; Courses narrow Majors; Courses +
    // Majors narrow Education. Within each dropdown every valid sibling
    // option stays visible (multi-select), and selected values stay reachable.

    // Courses: scope = selected batches + colleges; NOT narrowed by courses.
    const courseScope: BroadcastFilters = {
      ...e,
      batchYears: filters.batchYears,
      colleges: filters.colleges,
    };
    const courses = sorted(courseAll).filter(
      (course) => matchingFromDataset(dataset, { ...courseScope, courses: [course] }).length > 0,
    );
    for (const selected of filters.courses) if (!courses.includes(selected)) courses.push(selected);
    courses.sort((a, b) => a.localeCompare(b));

    // Education: scope = batches + colleges + courses; NOT narrowed by itself.
    const educationScope: BroadcastFilters = {
      ...e,
      batchYears: filters.batchYears,
      colleges: filters.colleges,
      courses: filters.courses,
    };
    const educationLevels = sorted(levelAll).filter(
      (level) => matchingFromDataset(dataset, { ...educationScope, educationLevels: [level] }).length > 0,
    );
    for (const selected of filters.educationLevels) if (!educationLevels.includes(selected)) educationLevels.push(selected);

    // Batches + Colleges: always full lists from real records (never shrink on select).
    const batchYears = [...batchAll].sort((a, b) => Number(b) - Number(a));
    for (const selected of filters.batchYears) if (!batchYears.includes(selected)) batchYears.push(selected);

    return {
      colleges: sorted(collegeSet),
      courses,
      batchYears,
      educationLevels,
      totalVerifiedAlumni,
    };
  } catch (error) {
    console.error("[chat] Broadcast audience options failed:", error);
    return { ...empty };
  }
}

export async function sendOarccBroadcast(input: {
  message: string;
  attachments?: ChatAttachment[];
  filters?: BroadcastFilters;
}): Promise<{ ok: boolean; message: string; broadcastId?: string; recipientCount?: number }> {
  const access = await requireAdmin("standard");
  if (!access.ok) return { ok: false, message: access.message };
  const message = (input.message ?? "").trim().slice(0, MAX_MESSAGE_LENGTH);
  const attachments = sanitizeAttachments(input.attachments);
  if (!message && attachments.length === 0) return { ok: false, message: "Write an announcement or attach a file first." };

  try {
    await ensureChatTables();
    const filters = sanitizeBroadcastFilters(input.filters);
    const recipients = await matchingBroadcastRecipients(filters);
    if (recipients.length === 0) return { ok: false, message: "No verified alumni match this audience." };

    const broadcastId = randomUUID();
    const { filterSummary } = buildFilterSummary(filters, recipients.length);
    const pool = getPool();
    const senderName = access.admin.fullName ?? access.admin.email ?? "OARCC Announcements";
    const preview = messagePreview(message, attachments);
    const filtersJson = JSON.stringify(filters);

    for (const recipient of recipients) {
      const session = await getOrCreateOpenSession(Number(recipient.id));
      await pool.execute(
        `INSERT INTO chat_messages
           (session_id, sender_type, sender_name, message, is_read, attachments_json,
            is_announcement, broadcast_id, broadcast_filter_summary, broadcast_filters_json)
         VALUES (?, 'admin', ?, ?, 0, ?, 1, ?, ?, ?)`,
        [
          session.id,
          senderName,
          message,
          attachments.length > 0 ? JSON.stringify(attachments) : null,
          broadcastId,
          filterSummary,
          filtersJson,
        ],
      );
      // Do not switch bot/agent mode; only surface unread + recency.
      await pool.execute(
        `UPDATE chat_sessions
            SET unread_alumni_count = unread_alumni_count + 1,
                last_message_preview = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ?`,
        [preview.slice(0, 255), session.id],
      );
    }

    return { ok: true, message: `Broadcast sent to ${recipients.length} matching alumni.`, broadcastId, recipientCount: recipients.length };
  } catch (error) {
    console.error("[chat] Broadcast failed:", error);
    return { ok: false, message: "The announcement could not be sent. Please try again." };
  }
}

export async function getBroadcastHistory(): Promise<BroadcastHistoryItem[]> {
  const access = await requireAdmin("standard");
  if (!access.ok) return [];
  try {
    await ensureChatTables();
    const [rows] = await getPool().query<Array<RowDataPacket & {
      id: number;
      sender_type: ChatSender;
      sender_name: string | null;
      message: string;
      is_read: number | boolean;
      is_deleted: number | boolean;
      is_edited: number | boolean;
      edit_history: string | ChatEditVersion[] | null;
      attachments_json: string | ChatAttachment[] | null;
      is_announcement: number | boolean;
      broadcast_id: string | null;
      broadcast_filter_summary: string | null;
      broadcast_filters_json: string | BroadcastFilters | null;
      created_at: Date | string;
      recipient_count: number;
    }>>(
      `SELECT m.broadcast_id,
              MIN(m.id) AS id,
              ANY_VALUE(m.sender_type) AS sender_type,
              ANY_VALUE(m.sender_name) AS sender_name,
              ANY_VALUE(m.message) AS message,
              ANY_VALUE(m.is_read) AS is_read,
              MAX(m.is_deleted) AS is_deleted,
              MAX(m.is_edited) AS is_edited,
              ANY_VALUE(m.edit_history) AS edit_history,
              ANY_VALUE(m.attachments_json) AS attachments_json,
              ANY_VALUE(m.is_announcement) AS is_announcement,
              m.broadcast_id AS broadcast_id,
              ANY_VALUE(m.broadcast_filter_summary) AS broadcast_filter_summary,
              ANY_VALUE(m.broadcast_filters_json) AS broadcast_filters_json,
              MIN(m.created_at) AS created_at,
              COUNT(*) AS recipient_count
         FROM chat_messages m
        WHERE m.is_announcement = 1 AND m.broadcast_id IS NOT NULL
        GROUP BY m.broadcast_id
        ORDER BY created_at ASC, id ASC`,
    );
    return rows.map((row) => ({
      ...toMessage({ ...row, session_id: 0 } as MessageRow),
      recipientCount: Number(row.recipient_count ?? 0),
    }));
  } catch (error) {
    console.error("[chat] Broadcast history failed:", error);
    return [];
  }
}

export async function editOarccBroadcast(broadcastId: string, messageInput: string): Promise<ChatActionResult> {
  const access = await requireAdmin("standard");
  if (!access.ok) return { ok: false, message: access.message };
  const message = (messageInput ?? "").trim().slice(0, MAX_MESSAGE_LENGTH);
  if (!broadcastId || !message) return { ok: false, message: "Broadcast id and message are required." };
  try {
    await ensureChatTables();
    await getPool().execute(
      `UPDATE chat_messages
          SET message = ?, is_edited = 1
        WHERE broadcast_id = ? AND is_announcement = 1 AND is_deleted = 0`,
      [message, broadcastId],
    );
    return { ok: true, message: "Broadcast updated." };
  } catch (error) {
    console.error("[chat] Broadcast edit failed:", error);
    return { ok: false, message: "The announcement could not be updated." };
  }
}

export async function deleteOarccBroadcast(broadcastId: string): Promise<ChatActionResult> {
  const access = await requireAdmin("standard");
  if (!access.ok) return { ok: false, message: access.message };
  if (!broadcastId) return { ok: false, message: "Broadcast id is required." };
  try {
    await ensureChatTables();
    await getPool().execute(
      `UPDATE chat_messages
          SET is_deleted = 1, message = 'This announcement was deleted', is_edited = 0
        WHERE broadcast_id = ? AND is_announcement = 1`,
      [broadcastId],
    );
    return { ok: true, message: "Broadcast deleted." };
  } catch (error) {
    console.error("[chat] Broadcast delete failed:", error);
    return { ok: false, message: "The announcement could not be deleted." };
  }
}

function batchLabel(value: number | string | Date | null): string {
  if (value === null || value === undefined || value === "") return "-";
  if (value instanceof Date) {
    const year = value.getUTCFullYear();
    return Number.isNaN(year) ? "-" : String(year);
  }
  const trimmed = String(value).trim();
  if (/^\d{4}$/.test(trimmed)) return trimmed;
  const parsed = Number(trimmed);
  if (Number.isFinite(parsed) && parsed > 0) return String(Math.round(parsed));
  const year = new Date(trimmed).getUTCFullYear();
  return Number.isNaN(year) ? trimmed || "-" : String(year);
}

type AlumniSearchRow = RowDataPacket & {
  id: number;
  full_name: string | null;
  first_name: string | null;
  last_name: string | null;
  email: string;
  contact_email: string | null;
  course: string | null;
  batch_year: number | string | null;
  college: string | null;
  has_avatar: number | boolean;
  avatar_updated_at: Date | string | null;
  batch_grad_year: number | string | null;
  edu_degree: string | null;
};

export async function searchVerifiedAlumni(queryInput: string): Promise<VerifiedAlumniSearch> {
  const access = await requireAdmin("standard");
  if (!access.ok) return { alumni: [], totalVerifiedAlumni: 0 };
  const query = (queryInput ?? "").trim();
  try {
    await ensureChatTables();
    await ensureAvatarSchema();
    const pool = getPool();
    const [[totalRow]] = await pool.query<Array<RowDataPacket & { total: number }>>(
      `SELECT COUNT(*) AS total
         FROM users u
         JOIN alumni_profiles p ON p.user_id = u.id
        WHERE u.role = 'alumni'
          AND COALESCE(u.is_active, 1) = 1
          AND COALESCE(u.is_deleted, 0) = 0
          AND COALESCE(p.is_deleted, 0) = 0
          AND LOWER(p.verification_status) = 'verified'`,
    );
    const totalVerifiedAlumni = Number(totalRow?.total ?? 0);

    if (query.length === 0) {
      return { alumni: [], totalVerifiedAlumni };
    }

    const like = `%${query.replace(/[\\%_]/g, (match) => `\\${match}`)}%`;
    const [rows] = await pool.query<AlumniSearchRow[]>(
      `SELECT u.id, u.full_name, u.email,
              p.first_name, p.last_name, p.contact_email,
              p.course, p.batch_year, p.college,
              (p.avatar_data IS NOT NULL) AS has_avatar, p.avatar_updated_at,
              (SELECT YEAR(e.graduated_on)
                 FROM alumni_education e
                WHERE e.user_id = u.id AND e.level = 'Baccalaureate Degree' AND e.graduated_on IS NOT NULL
                ORDER BY e.graduated_on DESC LIMIT 1) AS batch_grad_year,
              (SELECT e.degree FROM alumni_education e WHERE e.user_id = u.id ORDER BY e.id DESC LIMIT 1) AS edu_degree
         FROM users u
         JOIN alumni_profiles p ON p.user_id = u.id
        WHERE u.role = 'alumni'
          AND COALESCE(u.is_active, 1) = 1
          AND COALESCE(u.is_deleted, 0) = 0
          AND COALESCE(p.is_deleted, 0) = 0
          AND LOWER(p.verification_status) = 'verified'
          AND (
                LOWER(COALESCE(u.full_name, '')) LIKE LOWER(?)
             OR LOWER(COALESCE(p.first_name, '')) LIKE LOWER(?)
             OR LOWER(COALESCE(p.last_name, '')) LIKE LOWER(?)
             OR LOWER(COALESCE(p.middle_name, '')) LIKE LOWER(?)
             OR LOWER(CONCAT_WS(' ', u.full_name, p.first_name, p.middle_name, p.last_name)) LIKE LOWER(?)
             OR REPLACE(LOWER(CONCAT_WS(' ', u.full_name, p.first_name, p.middle_name, p.last_name)), ' ', '') LIKE LOWER(?)
             OR LOWER(u.email) LIKE LOWER(?)
             OR LOWER(COALESCE(p.contact_email, '')) LIKE LOWER(?)
             OR LOWER(COALESCE(p.course, '')) LIKE LOWER(?)
             OR LOWER(COALESCE(p.college, '')) LIKE LOWER(?)
             OR LOWER(CAST(p.batch_year AS CHAR)) LIKE LOWER(?)
             OR EXISTS (
                  SELECT 1 FROM alumni_education e
                   WHERE e.user_id = u.id
                     AND (
                          LOWER(COALESCE(e.school_id_no, '')) LIKE LOWER(?)
                       OR LOWER(COALESCE(e.degree, '')) LIKE LOWER(?)
                       OR LOWER(COALESCE(e.major, '')) LIKE LOWER(?)
                       OR LOWER(COALESCE(e.college, '')) LIKE LOWER(?)
                       OR LOWER(COALESCE(e.school, '')) LIKE LOWER(?)
                       OR LOWER(COALESCE(e.level, '')) LIKE LOWER(?)
                       OR CAST(YEAR(e.graduated_on) AS CHAR) LIKE LOWER(?)
                     )
                )
          )
        ORDER BY COALESCE(u.full_name, p.last_name, p.first_name) ASC
        LIMIT 50`,
      Array.from({ length: 18 }, () => like),
    );

    const alumni: VerifiedAlumniSearchResult[] = rows.map((row) => {
      const name =
        row.full_name?.trim() ||
        [row.first_name, row.last_name].filter(Boolean).join(" ").trim() ||
        row.email;
      return {
        alumniUserId: Number(row.id),
        name,
        avatarUrl: avatarUrlForUser(Number(row.id), row.has_avatar, row.avatar_updated_at),
        course: row.course?.trim() || row.edu_degree?.trim() || "Course not provided",
        batch: batchLabel(row.batch_year ?? row.batch_grad_year),
        email: row.email,
      };
    });
    return { alumni, totalVerifiedAlumni };
  } catch (error) {
    console.error("[chat] Verified alumni search failed:", error);
    return { alumni: [], totalVerifiedAlumni: 0 };
  }
}

export async function openAdminAlumniChat(alumniUserId: number): Promise<OpenAdminAlumniChatResult> {
  const access = await requireAdmin("standard");
  if (!access.ok) return { ok: false, message: access.message };
  if (!Number.isInteger(alumniUserId) || alumniUserId <= 0) return { ok: false, message: "Invalid alumnus." };
  try {
    await ensureChatTables();
    const pool = getPool();
    const [users] = await pool.query<Array<RowDataPacket & { id: number }>>(
      `SELECT u.id
         FROM users u
         JOIN alumni_profiles p ON p.user_id = u.id
        WHERE u.id = ?
          AND u.role = 'alumni'
          AND COALESCE(u.is_active, 1) = 1
          AND COALESCE(u.is_deleted, 0) = 0
          AND COALESCE(p.is_deleted, 0) = 0
          AND p.verification_status = 'verified'
        LIMIT 1`,
      [alumniUserId],
    );
    if (!users[0]) return { ok: false, message: "That alumnus is not a verified active account." };
    const session = await getOrCreateOpenSession(alumniUserId);
    await pool.execute(
      `UPDATE chat_sessions SET mode = 'agent', status = 'open', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [session.id],
    );
    return { ok: true, message: "Conversation opened.", sessionId: Number(session.id) };
  } catch (error) {
    console.error("[chat] Open alumni chat failed:", error);
    return { ok: false, message: "Could not open that conversation." };
  }
}

export async function getBroadcastRecipients(broadcastId: string): Promise<BroadcastRecipient[]> {
  const access = await requireAdmin("standard");
  if (!access.ok || !broadcastId) return [];
  try {
    await ensureChatTables();
    await ensureAvatarSchema();
    const [rows] = await getPool().query<Array<RowDataPacket & {
      alumni_user_id: number;
      name: string | null;
      first_name: string | null;
      last_name: string | null;
      email: string;
      course: string | null;
      batch_year: number | string | null;
      has_avatar: number | boolean;
      avatar_updated_at: Date | string | null;
      batch_grad_year: number | string | null;
      edu_degree: string | null;
    }>>(
      `SELECT DISTINCT s.alumni_user_id, u.full_name AS name, u.email,
              p.first_name, p.last_name, p.course, p.batch_year,
              (p.avatar_data IS NOT NULL) AS has_avatar, p.avatar_updated_at,
              (SELECT YEAR(e.graduated_on)
                 FROM alumni_education e
                WHERE e.user_id = s.alumni_user_id AND e.level = 'Baccalaureate Degree' AND e.graduated_on IS NOT NULL
                ORDER BY e.graduated_on DESC LIMIT 1) AS batch_grad_year,
              (SELECT e.degree FROM alumni_education e WHERE e.user_id = s.alumni_user_id ORDER BY e.id DESC LIMIT 1) AS edu_degree
         FROM chat_messages m
         JOIN chat_sessions s ON s.id = m.session_id
         JOIN users u ON u.id = s.alumni_user_id
         LEFT JOIN alumni_profiles p ON p.user_id = s.alumni_user_id
        WHERE m.broadcast_id = ? AND m.is_announcement = 1 AND m.is_deleted = 0
        ORDER BY name ASC, s.alumni_user_id ASC`,
      [broadcastId],
    );
    return rows.map((row) => ({
      alumniUserId: Number(row.alumni_user_id),
      name: row.name?.trim() || [row.first_name, row.last_name].filter(Boolean).join(" ").trim() || row.email,
      avatarUrl: avatarUrlForUser(Number(row.alumni_user_id), row.has_avatar, row.avatar_updated_at),
      course: row.course?.trim() || row.edu_degree?.trim() || "Course not provided",
      batch: batchLabel(row.batch_year ?? row.batch_grad_year),
      email: row.email,
    }));
  } catch (error) {
    console.error("[chat] Broadcast recipients failed:", error);
    return [];
  }
}
