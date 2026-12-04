export type ChatMode = "bot" | "agent" | "agent_active";
export type ChatAttachment = {
  url: string;
  name: string;
  type: "image" | "file";
  mimeType: string;
  size: number;
};
export type ChatStatus = "open" | "resolved";
export type ChatSender = "alumni" | "bot" | "admin";

export type ChatEditVersion = {
  message: string;
  editedAt: string;
};

export type BroadcastFilters = {
  colleges: string[];
  courses: string[];
  batchYears: string[];
  educationLevels: string[];
};

export type ChatMessage = {
  id: number;
  senderType: ChatSender;
  senderName: string | null;
  message: string;
  isRead: boolean;
  isEdited: boolean;
  isDeleted: boolean;
  editHistory: ChatEditVersion[];
  attachments: ChatAttachment[];
  isAnnouncement: boolean;
  broadcastId: string | null;
  broadcastFilterSummary: string | null;
  broadcastFilters: BroadcastFilters | null;
  createdAt: string;
  timeLabel: string;
};

export type BroadcastAudienceOptions = {
  colleges: string[];
  courses: string[];
  batchYears: string[];
  educationLevels: string[];
  totalVerifiedAlumni: number;
};

export type BroadcastAudience = {
  count: number;
  /** Total verified active alumni in the database, unfiltered. */
  totalVerifiedAlumni: number;
  filterSummary: string;
  label: string;
};

export type BroadcastHistoryItem = ChatMessage & { recipientCount: number };

export type BroadcastRecipient = {
  alumniUserId: number;
  name: string;
  avatarUrl: string | null;
  course: string;
  batch: string;
  email: string;
};

export type VerifiedAlumniSearchResult = {
  alumniUserId: number;
  name: string;
  avatarUrl: string | null;
  course: string;
  batch: string;
  email: string;
};

export type VerifiedAlumniSearch = {
  alumni: VerifiedAlumniSearchResult[];
  totalVerifiedAlumni: number;
};

export type OpenAdminAlumniChatResult =
  { ok: true; message: string; sessionId: number } | { ok: false; message: string };

export type AlumniChatSession = {
  id: number;
  mode: ChatMode;
  status: ChatStatus;
  messages: ChatMessage[];
};

export type AdminChatConversation = {
  id: number;
  alumniUserId: number;
  alumniName: string;
  avatarUrl: string | null;
  course: string;
  batch: string;
  mode: ChatMode;
  status: ChatStatus;
  unreadAdminCount: number;
  lastMessagePreview: string;
  updatedAt: string;
  updatedLabel: string;
};

export type AlumniChatResult =
  { ok: true; session: AlumniChatSession } | { ok: false; message: string };

export type AdminChatInboxResult =
  | { ok: true; conversations: AdminChatConversation[]; unreadTotal: number }
  | { ok: false; message: string };

export type ChatActionResult = { ok: true; message: string } | { ok: false; message: string };

export type ChatMutationResult =
  | { ok: true; message: string }
  | { ok: false; message: string; status: 400 | 401 | 403 | 404 | 500 };
