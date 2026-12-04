import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import {
  deleteOarccBroadcast,
  editOarccBroadcast,
  getAdminChatInbox,
  getAdminChatThread,
  getAdminChatUnreadCount,
  getAlumniChatThread,
  getBroadcastRecipients,
  openAdminAlumniChat,
  searchVerifiedAlumni,
  getAlumniChatUnreadCount,
  getBroadcastAudience,
  getBroadcastAudienceOptions as getBroadcastAudienceOptionsServer,
  getBroadcastHistory,
  returnAdminChatToBot,
  handoffAlumniChatToAgent,
  sendAdminChatMessage,
  sendAlumniChatMessage,
  sendOarccBroadcast,
} from "./chat.server";
import type { BroadcastFilters, ChatAttachment } from "./chat.types";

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
const broadcastFiltersSchema = z.object({
  colleges: z.array(z.string()).optional().default([]),
  courses: z.array(z.string()).optional().default([]),

  batchYears: z.array(z.string()).optional().default([]),
  educationLevels: z.array(z.string()).optional().default([]),
});
const sendBroadcastSchema = z.object({
  message: z.string().max(4000).optional().default(""),
  attachments: z.array(attachmentSchema).max(10).optional().default([]),
  filters: broadcastFiltersSchema.optional().default({
    colleges: [],
    courses: [],
    batchYears: [],
    educationLevels: [],
  }),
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

const emptyBroadcastFilters = {
  colleges: [],
  courses: [],
  batchYears: [],
  educationLevels: [],
};

export const getBroadcastAudienceCount = createServerFn({ method: "POST" })
  .validator(broadcastFiltersSchema.optional().default(emptyBroadcastFilters))
  .handler(async ({ data }) => getBroadcastAudience(data as BroadcastFilters));

export const getBroadcastAudienceOptions = createServerFn({ method: "POST" })
  .validator(broadcastFiltersSchema.optional().default(emptyBroadcastFilters))
  .handler(async ({ data }) => getBroadcastAudienceOptionsServer(data as BroadcastFilters));

export const sendOarccBroadcastAnnouncement = createServerFn({ method: "POST" })
  .validator(sendBroadcastSchema)
  .handler(async ({ data }) =>
    sendOarccBroadcast({
      message: data.message,
      attachments: data.attachments as ChatAttachment[],
      filters: data.filters as BroadcastFilters,
    }),
  );

export const getOarccBroadcastHistory = createServerFn({ method: "GET" }).handler(async () =>
  getBroadcastHistory(),
);

export const editOarccBroadcastAnnouncement = createServerFn({ method: "POST" })
  .validator(z.object({ broadcastId: z.string().min(1), message: z.string().max(4000) }))
  .handler(async ({ data }) => editOarccBroadcast(data.broadcastId, data.message));

export const deleteOarccBroadcastAnnouncement = createServerFn({ method: "POST" })
  .validator(z.object({ broadcastId: z.string().min(1) }))
  .handler(async ({ data }) => deleteOarccBroadcast(data.broadcastId));

export const getOarccBroadcastRecipients = createServerFn({ method: "POST" })
  .validator(z.object({ broadcastId: z.string().min(1) }))
  .handler(async ({ data }) => getBroadcastRecipients(data.broadcastId));

export const searchVerifiedAlumniConversations = createServerFn({ method: "POST" })
  .validator(z.object({ query: z.string().max(200).optional().default("") }))
  .handler(async ({ data }) => searchVerifiedAlumni(data.query));

export const openAdminAlumniConversation = createServerFn({ method: "POST" })
  .validator(z.object({ alumniUserId: z.number().int().positive() }))
  .handler(async ({ data }) => openAdminAlumniChat(data.alumniUserId));
