import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import {
  getAdminChatInbox,
  getAdminChatThread,
  getAdminChatUnreadCount,
  getAlumniChatThread,
  getAlumniChatUnreadCount,
  returnAdminChatToBot,
  handoffAlumniChatToAgent,
  sendAdminChatMessage,
  sendAlumniChatMessage,
} from "./chat.server";
import type { ChatAttachment } from "./chat.types";

const attachmentSchema = z.object({
  url: z.string().url().max(2048),
  name: z.string().max(255),
  type: z.enum(["image", "file"]),
  mimeType: z.string().max(255),
  size: z.number().nonnegative(),
});
const alumniMessageSchema = z.object({
  message: z.string().max(4000).optional().default(""),
  attachments: z.array(attachmentSchema).max(10).optional().default([]),
});
const sessionSchema = z.object({ sessionId: z.number().int().positive() });
const adminMessageSchema = sessionSchema.extend({
  message: z.string().max(4000).optional().default(""),
  attachments: z.array(attachmentSchema).max(10).optional().default([]),
});

export const getAlumniChat = createServerFn({ method: "GET" }).handler(async () =>
  getAlumniChatThread(),
);

export const sendAlumniChat = createServerFn({ method: "POST" })
  .validator(alumniMessageSchema)
  .handler(async ({ data }) =>
    sendAlumniChatMessage(data.message, data.attachments as ChatAttachment[]),
  );

export const handoffAlumniChat = createServerFn({ method: "POST" }).handler(async () =>
  handoffAlumniChatToAgent(),
);

export const getAdminChatConversations = createServerFn({ method: "GET" }).handler(async () =>
  getAdminChatInbox(),
);

export const getAdminChatUnread = createServerFn({ method: "GET" }).handler(async () =>
  getAdminChatUnreadCount(),
);

export const getAlumniChatUnread = createServerFn({ method: "GET" }).handler(async () =>
  getAlumniChatUnreadCount(),
);

export const getAdminChatMessages = createServerFn({ method: "POST" })
  .validator(sessionSchema)
  .handler(async ({ data }) => getAdminChatThread(data.sessionId));

export const sendAdminChat = createServerFn({ method: "POST" })
  .validator(adminMessageSchema)
  .handler(async ({ data }) =>
    sendAdminChatMessage(data.sessionId, data.message, data.attachments as ChatAttachment[]),
  );

export const returnAdminToChatbot = createServerFn({ method: "POST" })
  .validator(sessionSchema)
  .handler(async ({ data }) => returnAdminChatToBot(data.sessionId));
