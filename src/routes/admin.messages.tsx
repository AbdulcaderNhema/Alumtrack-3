import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowDown, ArrowLeft, Bot, Loader2, Megaphone, MessageCircle, Search, Send, X } from "lucide-react";

import { AdminShell } from "@/components/admin-shell";
import { ChatAttachmentComposer, type PendingAttachment } from "@/components/chat-attachment-composer";
import { ChatMessageItem } from "@/components/chat-message-item";
import { OarccBroadcastComposer } from "@/components/oarcc-broadcast-composer";
import { deleteMessage, editMessage } from "@/lib/chat-message-client";
import { AvatarImage } from "@/components/profile-avatar";
import {
  deleteOarccBroadcastAnnouncement,
  getAdminChatConversations,
  getAdminChatMessages,
  getOarccBroadcastHistory,
  getOarccBroadcastRecipients,
  openAdminAlumniConversation,
  returnAdminToChatbot,
  searchVerifiedAlumniConversations,
  sendAdminChat,
} from "@/lib/chat.functions";
import type {
  AdminChatConversation,
  BroadcastHistoryItem,
  BroadcastRecipient,
  ChatMessage,
  ChatMode,
  VerifiedAlumniSearchResult,
} from "@/lib/chat.types";

export const Route = createFileRoute("/admin/messages")({
  head: () => ({
    meta: [
      { title: "Messages - AlumTrack Admin" },
      {
        name: "description",
        content: "Read and reply to alumni support conversations in the OARCC admin inbox.",
      },
    ],
  }),
  loader: async () => getAdminChatConversations(),
  component: AdminMessagesPage,
});

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return `${parts[0]?.[0] ?? "A"}${parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : ""}`.toUpperCase();
}

function modeLabel(mode: ChatMode): string {
  if (mode === "agent") return "Agent Requested";
  if (mode === "agent_active") return "Admin Handling";
  return "Bot Active / Replied";
}

function modeBadgeClass(mode: ChatMode): string {
  if (mode === "agent" || mode === "agent_active") return "bg-amber-100 text-amber-800";
  return "bg-emerald-100 text-emerald-800";
}

function BroadcastHistory({
  items,
  onClose,
  onStartEdit,
  onDelete,
}: {
  items: BroadcastHistoryItem[];
  onClose: () => void;
  onStartEdit: (message: BroadcastHistoryItem) => void;
  onDelete: (messageId: number) => Promise<boolean>;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <Megaphone className="size-4 text-brand" />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-foreground">OARCC Announcements (Broadcast History)</p>
            <p className="text-[11px] text-muted-foreground">Review, edit, or retract previously sent broadcasts.</p>
          </div>
        </div>
        <button type="button" aria-label="Close broadcast history" onClick={onClose} className="flex size-8 items-center justify-center rounded-full hover:bg-muted">
          <X className="size-4" />
        </button>
      </header>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-5 sm:px-6">
        {items.length === 0 ? (
          <p className="py-10 text-center text-xs text-muted-foreground">No broadcasts sent yet.</p>
        ) : (
          items.map((item) => (
            <div key={item.broadcastId ?? item.id} className="space-y-1">
              <ChatMessageItem
                message={item}
                own
                theme="admin"
                large
                onStartEdit={(message) => onStartEdit(message as BroadcastHistoryItem)}
                onDelete={onDelete}
              />
              <p className="px-2 text-[10px] text-muted-foreground">
                {item.recipientCount} recipient{item.recipientCount === 1 ? "" : "s"}
                {item.broadcastFilterSummary ? ` · ${item.broadcastFilterSummary}` : ""}
              </p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function AdminMessagesPage() {
  const initialData = Route.useLoaderData();
  const [conversations, setConversations] = useState<AdminChatConversation[]>(
    initialData.ok ? initialData.conversations : [],
  );
  const [unreadTotal, setUnreadTotal] = useState(initialData.ok ? initialData.unreadTotal : 0);
  const [activeId, setActiveId] = useState<number | null>(
    initialData.ok ? (initialData.conversations[0]?.id ?? null) : null,
  );
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [mobileThreadOpen, setMobileThreadOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<PendingAttachment[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(initialData.ok ? "" : initialData.message);
  const [editing, setEditing] = useState<{ id: number; original: string } | null>(null);
  const [editingBackup, setEditingBackup] = useState("");
  const [isScrolledUp, setIsScrolledUp] = useState(false);
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [broadcastHistoryOpen, setBroadcastHistoryOpen] = useState(false);
  const [broadcasts, setBroadcasts] = useState<BroadcastHistoryItem[]>([]);
  const [editingBroadcast, setEditingBroadcast] = useState<BroadcastHistoryItem | null>(null);
  const [recipientBroadcast, setRecipientBroadcast] = useState<BroadcastHistoryItem | null>(null);
  const [recipients, setRecipients] = useState<BroadcastRecipient[]>([]);
  const [recipientSearch, setRecipientSearch] = useState("");
  const [recipientLoading, setRecipientLoading] = useState(false);
  const [alumniSearch, setAlumniSearch] = useState("");
  const [alumniResults, setAlumniResults] = useState<VerifiedAlumniSearchResult[]>([]);
  const [totalVerified, setTotalVerified] = useState(0);
  const [alumniSearchLoading, setAlumniSearchLoading] = useState(false);
  const threadRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const composerRef = useRef<HTMLFormElement>(null);
  const isAtBottomRef = useRef(true);
  const initialScrollDoneRef = useRef(false);

  const scrollToBottom = useCallback(() => {
    const apply = () => {
      const el = threadRef.current;
      if (!el) return;
      el.scrollTop = el.scrollHeight;
      isAtBottomRef.current = true;
      setIsScrolledUp(false);
    };
    apply();
    if (typeof window !== "undefined") window.requestAnimationFrame(apply);
  }, []);

  const handleScroll = useCallback(() => {
    const el = threadRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    isAtBottomRef.current = atBottom;
    setIsScrolledUp(!atBottom);
  }, []);

  // Only scroll for the user's own initial rendering or images loading while at bottom.
  const handleImageLoad = useCallback(() => {
    if (!initialScrollDoneRef.current || isAtBottomRef.current) scrollToBottom();
  }, [scrollToBottom]);

  const cancelEditing = useCallback(() => {
    setEditing(null);
    setDraft(editingBackup);
    setEditingBackup("");
  }, [editingBackup]);

  const startEdit = useCallback(
    (message: ChatMessage) => {
      setEditingBackup((prev) => (editing ? prev : draft));
      setEditing({ id: message.id, original: message.message });
      setDraft(message.message);
      setPending([]);
      setTimeout(() => {
        const input = inputRef.current;
        input?.focus();
        input?.setSelectionRange(message.message.length, message.message.length);
      }, 0);
    },
    [draft, editing],
  );

  // Escape or clicking outside the composer cancels editing without sending.
  useEffect(() => {
    if (!editing) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        cancelEditing();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (composerRef.current?.contains(target)) return;
      cancelEditing();
    };
    document.addEventListener("keydown", onKeyDown);
    const timer = window.setTimeout(() => document.addEventListener("pointerdown", onPointerDown), 0);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      window.clearTimeout(timer);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [editing, cancelEditing]);

  const activeConversation = useMemo(
    () => conversations.find((item) => item.id === activeId) ?? null,
    [conversations, activeId],
  );

  // Global verified alumni search across users + profiles + education.
  useEffect(() => {
    const query = alumniSearch.trim();
    let active = true;
    if (query.length === 0) {
      setAlumniResults([]);
      return;
    }
    setAlumniSearchLoading(true);
    void searchVerifiedAlumniConversations({ data: { query } })
      .then((result) => {
        if (!active) return;
        setAlumniResults(result.alumni);
        setTotalVerified(result.totalVerifiedAlumni);
      })
      .catch(() => {
        if (active) setAlumniResults([]);
      })
      .finally(() => {
        if (active) setAlumniSearchLoading(false);
      });
    return () => {
      active = false;
    };
  }, [alumniSearch]);

  // Fetch total verified count for search placeholder even before typing.
  useEffect(() => {
    let active = true;
    void searchVerifiedAlumniConversations({ data: { query: "" } })
      .then((result) => {
        if (active) setTotalVerified(result.totalVerifiedAlumni);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const recipientFiltered = useMemo(() => {
    const term = recipientSearch.trim().toLowerCase();
    if (!term) return recipients;
    return recipients.filter((recipient) =>
      `${recipient.name} ${recipient.course} ${recipient.batch} ${recipient.email}`.toLowerCase().includes(term),
    );
  }, [recipients, recipientSearch]);

  const refreshInbox = useCallback(async () => {
    try {
      const result = await getAdminChatConversations();
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setConversations(result.conversations);
      setUnreadTotal(result.unreadTotal);
      setError("");
      setActiveId((current) => {
        if (current && result.conversations.some((item) => item.id === current)) return current;
        return result.conversations[0]?.id ?? null;
      });
    } catch (refreshError) {
      console.error("[admin-chat] Inbox refresh failed:", refreshError);
    }
  }, []);

  const refreshBroadcasts = useCallback(async () => {
    try {
      const items = await getOarccBroadcastHistory();
      setBroadcasts(items);
    } catch (historyError) {
      console.error("[admin-chat] Broadcast history failed:", historyError);
    }
  }, []);

  const refreshThread = useCallback(async (sessionId: number) => {
    try {
      const result = await getAdminChatMessages({ data: { sessionId } });
      if (result.ok) setMessages(result.session.messages);
      else setError(result.message);
    } catch (threadError) {
      console.error("[admin-chat] Thread refresh failed:", threadError);
    }
  }, []);

  useEffect(() => {
    void refreshBroadcasts();
  }, [refreshBroadcasts]);

  useEffect(() => {
    if (activeId === null) {
      setMessages([]);
      return;
    }
    let active = true;
    setLoadingThread(true);
    void getAdminChatMessages({ data: { sessionId: activeId } })
      .then((result) => {
        if (!active) return;
        if (result.ok) setMessages(result.session.messages);
        else setError(result.message);
      })
      .catch((threadError: unknown) => {
        if (!active) return;
        console.error("[admin-chat] Thread load failed:", threadError);
        setError("The conversation could not be loaded right now.");
      })
      .finally(() => {
        if (active) setLoadingThread(false);
      });
    return () => {
      active = false;
    };
  }, [activeId]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void refreshInbox();
      if (activeId !== null) void refreshThread(activeId);
    }, 3500);
    return () => window.clearInterval(timer);
  }, [activeId, refreshInbox, refreshThread]);

  // Reset initial-scroll tracking whenever the selected conversation changes.
  useEffect(() => {
    if (activeId === null) return;
    initialScrollDoneRef.current = false;
    isAtBottomRef.current = true;
    setIsScrolledUp(false);
  }, [activeId]);

  // Smart scroll: jump to latest ONCE on open/conversation switch + initial render.
  // Never force-scroll on background polling or re-renders; user scroll freedom preserved.
  useEffect(() => {
    if (activeId === null || loadingThread) return;
    if (!initialScrollDoneRef.current) {
      scrollToBottom();
      initialScrollDoneRef.current = true;
    }
  }, [activeId, loadingThread, messages, scrollToBottom]);

  const submitReply = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeId || sending) return;

    // Messenger-style editing: saving the edited text happens in the bottom bar.
    if (editing) {
      const text = draft.trim();
      if (!text) return;
      setSending(true);
      setError("");
      try {
        const ok = await editMessage(editing.id, text);
        if (!ok) {
          setError("Could not save this edit. Try again.");
          return;
        }
        setEditing(null);
        setEditingBackup("");
        setDraft("");
        await refreshThread(activeId);
      } catch (editError) {
        console.error("[admin-chat] Edit failed:", editError);
        setError("Could not save this edit. Try again.");
      } finally {
        setSending(false);
      }
      return;
    }

    const message = draft.trim();
    const attachments = pending.map((item) => item.attachment);
    if (!message && attachments.length === 0) return;
    setSending(true);
    setError("");
    setDraft("");
    setPending([]);
    try {
      const result = await sendAdminChat({ data: { sessionId: activeId, message, attachments } });
      if (!result.ok) {
        setDraft(message);
        setPending(pending);
        setError(result.message);
      } else {
        await Promise.all([refreshThread(activeId), refreshInbox()]);
        scrollToBottom();
      }
    } catch (sendError) {
      console.error("[admin-chat] Reply failed:", sendError);
      setDraft(message);
      setPending(pending);
      setError("Your reply could not be sent. Please try again.");
    } finally {
      setSending(false);
    }
  };

  const startBroadcast = () => {
    setBroadcastOpen(true);
    setBroadcastHistoryOpen(true);
    setMobileThreadOpen(true);
    setEditingBroadcast(null);
  };

  const openBroadcastHistory = () => {
    setBroadcastHistoryOpen(true);
    setBroadcastOpen(true);
    setMobileThreadOpen(true);
  };

  const startBroadcastEdit = (message: BroadcastHistoryItem) => {
    setEditingBroadcast(message);
    setBroadcastOpen(true);
    setBroadcastHistoryOpen(true);
    setMobileThreadOpen(true);
  };

  const openAlumniConversation = async (alumniUserId: number) => {
    setRecipientBroadcast(null);
    setRecipientSearch("");
    try {
      const result = await openAdminAlumniConversation({ data: { alumniUserId } });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setActiveId(result.sessionId);
      setBroadcastOpen(false);
      setBroadcastHistoryOpen(false);
      setMobileThreadOpen(true);
      setAlumniSearch("");
      setAlumniResults([]);
      await refreshInbox();
      setActiveId(result.sessionId);
    } catch {
      setError("Could not open that conversation.");
    }
  };

  const openRecipients = async (message: BroadcastHistoryItem) => {
    const broadcastId = message.broadcastId;
    if (!broadcastId) return;
    setRecipientBroadcast(message);
    setRecipientSearch("");
    setRecipients([]);
    setRecipientLoading(true);
    try {
      const items = await getOarccBroadcastRecipients({ data: { broadcastId } });
      setRecipients(items);
    } catch {
      setRecipients([]);
    } finally {
      setRecipientLoading(false);
    }
  };

  const deleteBroadcast = async (messageId: number): Promise<boolean> => {
    const item = broadcasts.find((broadcast) => broadcast.id === messageId);
    const broadcastId = item?.broadcastId;
    if (!broadcastId) return false;
    try {
      const result = await deleteOarccBroadcastAnnouncement({ data: { broadcastId } });
      if (!result.ok) return false;
      await refreshBroadcasts();
      if (activeId !== null) await refreshThread(activeId);
      return true;
    } catch {
      return false;
    }
  };

  const returnToChatbot = async () => {
    if (!activeId || sending) return;
    const sessionId = activeId;
    const previousConversations = conversations;
    setSending(true);
    setError("");
    // Optimistically switch local state so the header/button update immediately.
    setConversations((current) =>
      current.map((item) =>
        item.id === sessionId ? { ...item, mode: "bot", status: "open" } : item,
      ),
    );
    try {
      const result = await returnAdminToChatbot({ data: { sessionId } });
      if (!result.ok) {
        setConversations(previousConversations);
        setError(result.message);
        return;
      }
      await Promise.all([refreshThread(sessionId), refreshInbox()]);
    } catch (handoffError) {
      console.error("[admin-chat] Return to chatbot failed:", handoffError);
      setConversations(previousConversations);
      setError("Could not return this conversation to Chatbot AI.");
    } finally {
      setSending(false);
    }
  };

  return (
    <AdminShell title="Messages" subtitle="OARCC support conversations with alumni.">
      {error && conversations.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-6">
          <p className="text-sm font-semibold text-foreground">Messages unavailable</p>
          <p className="mt-2 text-sm text-muted-foreground">{error}</p>
        </div>
      ) : (
        <div
          className={`grid w-full min-w-0 overflow-hidden rounded-2xl border border-border bg-card shadow-sm md:grid-cols-[280px_minmax(0,1fr)] lg:grid-cols-[320px_1fr] lg:h-[calc(100vh-150px)] lg:min-h-[580px] ${
            activeConversation && mobileThreadOpen
              ? "h-[calc(100dvh-110px)] min-h-[520px]"
              : "h-[min(680px,calc(100dvh-220px))] min-h-[480px]"
          }`}
        >
          <aside
            className={`${activeConversation && mobileThreadOpen ? "hidden lg:flex" : "flex"} relative min-h-0 min-w-0 flex-col border-b border-border md:border-b-0 md:border-r`}
          >
            <div className="border-b border-border px-4 py-3">
              <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
                <MessageCircle className="size-4 text-brand" /> Conversations
              </h2>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {conversations.length} conversation{conversations.length === 1 ? "" : "s"} ·{" "}
                {unreadTotal} unread
              </p>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto pb-16">
              {/* Global verified alumni search across users + profiles + education. */}
              <div className="relative border-b border-border px-3 py-2">
                <div className="flex h-8 items-center gap-2 rounded-xl border border-border bg-background px-2.5">
                  <Search className="size-3.5 shrink-0 text-muted-foreground" />
                  <input
                    value={alumniSearch}
                    onChange={(event) => setAlumniSearch(event.target.value)}
                    placeholder="Search..."
                    aria-label="Search verified alumni"
                    className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
                  />
                  {alumniSearch && (
                    <button
                      type="button"
                      aria-label="Clear alumni search"
                      onClick={() => {
                        setAlumniSearch("");
                        setAlumniResults([]);
                      }}
                      className="flex size-5 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
                    >
                      <X className="size-3" />
                    </button>
                  )}
                </div>
                {alumniSearch.trim().length > 0 && (
                  <div className="absolute left-3 right-3 top-11 z-20 max-h-64 overflow-y-auto rounded-xl border border-border bg-card shadow-lg">
                    {alumniSearchLoading ? (
                      <p className="px-3 py-3 text-center text-xs text-muted-foreground">Searching…</p>
                    ) : alumniResults.length === 0 ? (
                      <p className="px-3 py-3 text-center text-xs text-muted-foreground">No verified alumni found.</p>
                    ) : (
                      alumniResults.map((result) => (
                        <button
                          key={result.alumniUserId}
                          type="button"
                          onClick={() => void openAlumniConversation(result.alumniUserId)}
                          className="flex w-full min-w-0 items-center gap-2 border-b border-border px-3 py-2 text-left last:border-b-0 hover:bg-muted/60"
                        >
                          <AvatarImage
                            userId={result.alumniUserId}
                            name={result.name}
                            initials={initials(result.name)}
                            avatarUrl={result.avatarUrl}
                            sizeClassName="size-8 ring-1 ring-highlight/60"
                            textClassName="text-[10px]"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-semibold text-foreground">{result.name}</span>
                            <span className="block truncate text-[10px] text-muted-foreground">
                              {result.course} · Batch {result.batch}
                            </span>
                          </span>
                          <span className="shrink-0 rounded-full bg-brand/5 px-2 py-0.5 text-[9px] font-bold text-brand">
                            Open chat
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={openBroadcastHistory}
                className={`flex w-full min-w-0 items-center gap-3 border-b border-border px-3 py-3 text-left transition-colors hover:bg-muted/60 ${broadcastHistoryOpen ? "bg-brand/5" : ""}`}
              >
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#7A1315]/10 text-brand">
                  <Megaphone className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-bold text-foreground">OARCC Announcements (Broadcast History)</span>
                  <span className="mt-0.5 block truncate text-[10px] text-muted-foreground">
                    {broadcasts.length} broadcast{broadcasts.length === 1 ? "" : "s"} · review, edit, or retract
                  </span>
                </span>
              </button>
              {conversations.length === 0 ? (
                <p className="px-4 py-10 text-center text-xs text-muted-foreground">
                  No alumni conversations yet. Agent handoffs and alumni messages will appear here.
                </p>
              ) : (
                conversations.map((conversation) => {
                  const selected = conversation.id === activeId;
                  const unread = conversation.unreadAdminCount > 0;
                  return (
                    <button
                      key={conversation.id}
                      type="button"
                      onClick={() => {
                        setActiveId(conversation.id);
                        setMobileThreadOpen(true);
                        setBroadcastOpen(false);
                        setBroadcastHistoryOpen(false);
                      }}
                      className={`flex w-full min-w-0 items-center gap-3 border-b border-border px-3 py-3 text-left transition-colors hover:bg-muted/60 ${selected ? "bg-brand/5" : ""}`}
                    >
                      <AvatarImage
                        userId={conversation.alumniUserId}
                        name={conversation.alumniName}
                        initials={initials(conversation.alumniName)}
                        avatarUrl={conversation.avatarUrl}
                        sizeClassName="size-11 ring-2 ring-highlight/60"
                        textClassName="text-xs"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex min-w-0 items-center justify-between gap-2">
                          <span
                            className={`truncate text-xs ${unread ? "font-bold text-foreground" : "font-semibold text-foreground/90"}`}
                          >
                            {conversation.alumniName}
                          </span>
                          <span className="shrink-0 text-[9px] text-muted-foreground">
                            {conversation.updatedLabel}
                          </span>
                        </span>
                        <span className="mt-0.5 flex min-w-0 items-center gap-1.5">
                          <span className="min-w-0 truncate text-[10px] text-muted-foreground">
                            {conversation.course} · Batch {conversation.batch}
                          </span>
                          <span
                            className={`shrink-0 rounded-full px-1.5 py-0.5 text-[8px] font-semibold leading-none ${modeBadgeClass(conversation.mode)}`}
                          >
                            {modeLabel(conversation.mode)}
                          </span>
                        </span>
                        <span
                          className={`mt-1 block truncate text-[11px] ${unread ? "font-bold text-foreground" : "text-muted-foreground"}`}
                        >
                          {conversation.lastMessagePreview}
                        </span>
                      </span>
                      {unread && (
                        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-brand text-[9px] font-bold text-brand-foreground">
                          {conversation.unreadAdminCount > 99
                            ? "99+"
                            : conversation.unreadAdminCount}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
            <button
              type="button"
              aria-label="New Broadcast / Announcement"
              title="New Broadcast / Announcement"
              onClick={startBroadcast}
              className="absolute bottom-3 right-3 z-10 flex size-11 items-center justify-center rounded-full bg-[#7A1315] text-white shadow-lg ring-2 ring-white/80 transition-transform hover:scale-105 hover:bg-[#5A0012]"
            >
              <Megaphone className="size-5" />
            </button>
          </aside>

          <section
            className={`${
              (activeConversation && mobileThreadOpen) || broadcastOpen || broadcastHistoryOpen
                ? "flex"
                : "hidden lg:flex"
            } min-h-0 min-w-0 flex-col bg-[#FAF6F0]/50`}
          >
            {broadcastOpen || broadcastHistoryOpen ? (
              <OarccBroadcastComposer
                onClose={() => {
                  setBroadcastOpen(false);
                  setBroadcastHistoryOpen(false);
                  setEditingBroadcast(null);
                }}
                onSent={refreshBroadcasts}
                editingBroadcast={editingBroadcast}
                onCancelEdit={() => setEditingBroadcast(null)}
                items={broadcasts}
                onDelete={deleteBroadcast}
                onStartEdit={startBroadcastEdit}
                onOpenRecipients={(message) => void openRecipients(message)}
              />
            ) : activeConversation ? (
              <>
                <header className="flex shrink-0 items-center gap-3 border-b border-border bg-card px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setMobileThreadOpen(false)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-brand lg:hidden"
                  >
                    <ArrowLeft className="size-3.5" /> Back to conversations
                  </button>
                  <AvatarImage
                    userId={activeConversation.alumniUserId}
                    name={activeConversation.alumniName}
                    initials={initials(activeConversation.alumniName)}
                    avatarUrl={activeConversation.avatarUrl}
                    sizeClassName="size-10 ring-2 ring-highlight/60"
                    textClassName="text-xs"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-foreground">
                      {activeConversation.alumniName}
                    </span>
                    <span className="block truncate text-[11px] text-muted-foreground">
                      {activeConversation.course} · Batch {activeConversation.batch}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[9px] font-semibold ${modeBadgeClass(activeConversation.mode)}`}
                  >
                    {modeLabel(activeConversation.mode)}
                  </span>
                  {activeConversation.mode !== "bot" && (
                    <button
                      type="button"
                      onClick={() => void returnToChatbot()}
                      disabled={sending}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-brand bg-brand px-3 py-1.5 text-[11px] font-bold text-brand-foreground transition-colors hover:bg-brand-dark disabled:opacity-50"
                      aria-label="Return to Chatbot AI"
                      title="Return to Chatbot AI"
                    >
                      <Bot className="size-3.5" /> Return to Chatbot AI
                    </button>
                  )}
                </header>

                <div className="relative min-h-0 flex-1">
                  <div
                    ref={threadRef}
                    onScroll={handleScroll}
                    className="h-full space-y-4 overflow-y-auto px-4 py-5 sm:px-6"
                  >
                    {loadingThread && messages.length === 0 && (
                      <div className="flex justify-center py-8 text-xs text-muted-foreground">
                        <Loader2 className="mr-2 size-4 animate-spin" /> Loading conversation…
                      </div>
                    )}
                    {messages.map((item) => (
                      <ChatMessageItem
                        key={item.id}
                        message={item}
                        own={item.senderType === "admin"}
                        theme="admin"
                        large
                        onImageLoad={handleImageLoad}
                        onStartEdit={startEdit}
                        onDelete={async (id) => {
                          const ok = await deleteMessage(id);
                          if (ok && activeId !== null) await refreshThread(activeId);
                          return ok;
                        }}
                      />
                    ))}
                  </div>
                  {isScrolledUp && (
                    <button
                      type="button"
                      onClick={scrollToBottom}
                      aria-label="Scroll to latest"
                      title="Scroll to latest"
                      className="absolute bottom-3 right-3 z-10 flex w-9 h-9 items-center justify-center rounded-full border border-[#7A1C1C]/20 bg-white/75 shadow-[0_4px_14px_rgba(0,0,0,0.10)] backdrop-blur-md transition-all hover:scale-105 hover:bg-white/90 active:scale-95"
                    >
                      <ArrowDown className="w-4 h-4 text-[#7A1C1C]" strokeWidth={2.5} />
                    </button>
                  )}
                </div>

                {error && (
                  <p
                    role="alert"
                    className="mx-4 mb-2 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700"
                  >
                    {error}
                  </p>
                )}
                <form
                  ref={composerRef}
                  onSubmit={submitReply}
                  className="shrink-0 border-t border-border bg-card p-4 sm:p-5"
                >
                  {editing && (
                    <div className="mb-2 flex items-center justify-between rounded-lg border border-[#7a1c24]/15 bg-[#7a1c24]/10 px-3 py-1.5 text-[11px] font-semibold text-[#5c3a3e]">
                      <span>Editing message</span>
                      <button
                        type="button"
                        aria-label="Cancel editing"
                        onClick={cancelEditing}
                        className="flex size-5 items-center justify-center rounded-full text-[#5c3a3e] hover:bg-[#7a1c24]/10"
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                  )}
                  <ChatAttachmentComposer
                    pending={pending}
                    onChange={setPending}
                    disabled={sending || !!editing}
                  >
                    <input
                      ref={inputRef}
                      value={draft}
                      onChange={(event) => setDraft(event.target.value)}
                      maxLength={4000}
                      aria-label="Reply to alumni"
                      placeholder={editing ? "Edit message…" : "Write a reply…"}
                      className="min-w-0 flex-1 rounded-full border border-border bg-background px-4 py-3 text-sm text-foreground outline-none focus:border-brand"
                    />
                    <button
                      type="submit"
                      disabled={editing ? !draft.trim() || sending : (!draft.trim() && pending.length === 0) || sending}
                      className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand text-brand-foreground hover:bg-brand-dark disabled:opacity-40"
                      aria-label="Send reply"
                    >
                      {sending ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Send className="size-4" />
                      )}
                    </button>
                  </ChatAttachmentComposer>
                </form>
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
                <MessageCircle className="size-10 text-brand/50" />
                <p className="mt-3 text-sm font-semibold text-foreground">Select a conversation</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Choose an alumni message from the list to read and reply.
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {recipientBroadcast && (
        <div
          className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 p-4"
          onClick={() => setRecipientBroadcast(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Broadcast recipients"
        >
          <div
            className="flex max-h-[82vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-foreground">
                  {recipientBroadcast.recipientCount.toLocaleString()} recipients
                </p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {recipientBroadcast.broadcastFilterSummary ?? "OARCC Announcement"}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close recipients"
                onClick={() => setRecipientBroadcast(null)}
                className="flex size-8 items-center justify-center rounded-full hover:bg-muted"
              >
                <X className="size-4" />
              </button>
            </header>
            <div className="shrink-0 border-b border-border px-4 py-2">
              <div className="flex h-8 items-center gap-2 rounded-xl border border-border bg-background px-2.5">
                <Search className="size-3.5 shrink-0 text-muted-foreground" />
                <input
                  value={recipientSearch}
                  onChange={(event) => setRecipientSearch(event.target.value)}
                  placeholder="Filter recipients..."
                  aria-label="Filter recipients"
                  className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground"
                />
                {recipientSearch && (
                  <button
                    type="button"
                    aria-label="Clear recipient filter"
                    onClick={() => setRecipientSearch("")}
                    className="flex size-5 items-center justify-center rounded-full hover:bg-muted"
                  >
                    <X className="size-3" />
                  </button>
                )}
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {recipientLoading ? (
                <p className="px-4 py-8 text-center text-xs text-muted-foreground">Loading recipients…</p>
              ) : recipientFiltered.length === 0 ? (
                <p className="px-4 py-8 text-center text-xs text-muted-foreground">No matching recipients.</p>
              ) : (
                recipientFiltered.map((recipient) => (
                  <button
                    key={recipient.alumniUserId}
                    type="button"
                    onClick={() => void openAlumniConversation(recipient.alumniUserId)}
                    className="flex w-full min-w-0 items-center gap-3 border-b border-border px-4 py-2.5 text-left last:border-b-0 hover:bg-muted/60"
                  >
                    <AvatarImage
                      userId={recipient.alumniUserId}
                      name={recipient.name}
                      initials={initials(recipient.name)}
                      avatarUrl={recipient.avatarUrl}
                      sizeClassName="size-9 ring-1 ring-highlight/60"
                      textClassName="text-[10px]"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-semibold text-foreground">{recipient.name}</span>
                      <span className="block truncate text-[10px] text-muted-foreground">
                        {recipient.course} · Batch {recipient.batch}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-full bg-brand/5 px-2 py-0.5 text-[9px] font-bold text-brand">
                      Open chat
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
