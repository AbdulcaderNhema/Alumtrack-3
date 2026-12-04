import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Loader2, Megaphone, Send, X } from "lucide-react";

import { ChatAttachmentComposer, type PendingAttachment } from "@/components/chat-attachment-composer";
import { MultiFilterSelect } from "@/components/multi-filter-select";
import { COLLEGE_OPTIONS, COURSE_OPTIONS, coursesForCollege } from "@/lib/msu-colleges";
import { EDUCATION_LEVELS } from "@/lib/registration.types";
import {
  editOarccBroadcastAnnouncement,
  getBroadcastAudienceCount,
  getBroadcastAudienceOptions,
  sendOarccBroadcastAnnouncement,
} from "@/lib/chat.functions";
import type { BroadcastFilters, BroadcastHistoryItem } from "@/lib/chat.types";

const EMPTY_FILTERS: BroadcastFilters = {
  colleges: [],
  courses: [],
  majors: [],
  batchYears: [],
  educationLevels: [],
};

function targetingLabel(count: number, filters: BroadcastFilters): string {
  const anyFilter =
    filters.colleges.length > 0 ||
    filters.courses.length > 0 ||
    filters.majors.length > 0 ||
    filters.batchYears.length > 0 ||
    filters.educationLevels.length > 0;
  if (!anyFilter) return `All Verified Alumni (${count.toLocaleString()})`;
  return `${count.toLocaleString()} matching alumni`;
}

export function OarccBroadcastComposer({
  onClose,
  onSent,
  editingBroadcast,
  onCancelEdit,
}: {
  onClose: () => void;
  onSent: () => void | Promise<void>;
  editingBroadcast: BroadcastHistoryItem | null;
  onCancelEdit: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<PendingAttachment[]>([]);
  const [filters, setFilters] = useState<BroadcastFilters>(EMPTY_FILTERS);
  const [count, setCount] = useState(0);
  const [filterSummary, setFilterSummary] = useState("All Verified Alumni (0)");
  const [majors, setMajors] = useState<string[]>([]);
  const [batchYears, setBatchYears] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const isEditing = editingBroadcast !== null;

  useEffect(() => {
    if (editingBroadcast) {
      setDraft(editingBroadcast.message);
      setPending([]);
    }
  }, [editingBroadcast]);

  // Live matching recipient counter.
  useEffect(() => {
    let active = true;
    void getBroadcastAudienceCount({ data: filters })
      .then((result) => {
        if (!active) return;
        setCount(result.count);
        setFilterSummary(result.filterSummary);
      })
      .catch(() => {
        if (active) setCount(0);
      });
    return () => {
      active = false;
    };
  }, [filters]);

  // Cascading options, especially Majors strictly by selected college(s) + course(s).
  useEffect(() => {
    let active = true;
    void getBroadcastAudienceOptions({ data: filters })
      .then((result) => {
        if (!active) return;
        setMajors(result.majors);
        setBatchYears(result.batchYears);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [filters]);

  const courseOptions = useMemo(() => {
    const base =
      filters.colleges.length === 0
        ? [...COURSE_OPTIONS]
        : [...new Set(filters.colleges.flatMap((college) => coursesForCollege(college)))];
    for (const course of filters.courses) base.push(course);
    return [...new Set(base)].sort();
  }, [filters.colleges, filters.courses]);

  const onCollegesChange = (next: string[]) => {
    setFilters((prev) => {
      const allowed = new Set(next.flatMap((college) => coursesForCollege(college)));
      return {
        ...prev,
        colleges: next,
        courses: next.length === 0 ? prev.courses : prev.courses.filter((course) => allowed.has(course)),
      };
    });
  };

  const onCoursesChange = (next: string[]) => {
    setFilters((prev) => ({ ...prev, courses: next }));
  };

  const onMajorsChange = (next: string[]) => {
    setFilters((prev) => ({ ...prev, majors: next }));
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const message = draft.trim();
    const attachments = pending.map((item) => item.attachment);
    if (sending) return;

    if (isEditing && editingBroadcast?.broadcastId) {
      if (!message) return;
      setSending(true);
      setError("");
      try {
        const result = await editOarccBroadcastAnnouncement({
          data: { broadcastId: editingBroadcast.broadcastId, message },
        });
        if (!result.ok) {
          setError(result.message);
          return;
        }
        setDraft("");
        onCancelEdit();
        await onSent();
      } catch {
        setError("The announcement could not be updated.");
      } finally {
        setSending(false);
      }
      return;
    }

    if (!message && attachments.length === 0) return;
    setSending(true);
    setError("");
    try {
      const result = await sendOarccBroadcastAnnouncement({
        data: { message, attachments, filters },
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setDraft("");
      setPending([]);
      await onSent();
    } catch {
      setError("The announcement could not be sent. Please try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#FAF6F0]/50">
      <header className="shrink-0 border-b border-border bg-card px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-full bg-[#7A1315] text-white">
              <Megaphone className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-foreground">
                {isEditing ? "Edit Broadcast" : "New Broadcast / Announcement"}
              </p>
              <p className="text-[11px] text-muted-foreground">Send a Messenger-style announcement to matching alumni.</p>
            </div>
          </div>
          <button type="button" aria-label="Close broadcast" onClick={onClose} className="flex size-8 items-center justify-center rounded-full hover:bg-muted">
            <X className="size-4" />
          </button>
        </div>
      </header>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-6">
        <div className="rounded-2xl border border-border bg-card p-3">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Audience filters</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <MultiFilterSelect
              placeholder="All Colleges"
              allLabel="All Colleges"
              options={[...COLLEGE_OPTIONS]}
              value={filters.colleges}
              onChange={onCollegesChange}
            />
            <MultiFilterSelect
              placeholder="All Courses"
              allLabel="All Courses"
              options={courseOptions}
              value={filters.courses}
              onChange={onCoursesChange}
            />
            <MultiFilterSelect
              placeholder="All Majors"
              allLabel="All Majors"
              options={majors}
              value={filters.majors}
              onChange={onMajorsChange}
            />
            <MultiFilterSelect
              placeholder="All Batches"
              allLabel="All Batches"
              options={batchYears}
              value={filters.batchYears}
              onChange={(next) => setFilters((prev) => ({ ...prev, batchYears: next }))}
            />
            <MultiFilterSelect
              placeholder="All Education"
              allLabel="All Education"
              options={[...EDUCATION_LEVELS]}
              value={filters.educationLevels}
              onChange={(next) => setFilters((prev) => ({ ...prev, educationLevels: next }))}
            />
          </div>
          <p className="mt-3 rounded-xl bg-[#7A1315]/5 px-3 py-2 text-[11px] font-semibold text-[#7A1315]">
            Targeting: {targetingLabel(count, filters)}
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">{filterSummary}</p>
        </div>
      </div>

      {error && (
        <p role="alert" className="mx-4 mb-2 rounded-lg bg-red-50 px-3 py-2 text-[11px] text-red-700">
          {error}
        </p>
      )}

      <form onSubmit={(event) => void submit(event)} className="shrink-0 border-t border-border bg-card p-4 sm:p-5">
        {isEditing && (
          <div className="mb-2 flex items-center justify-between rounded-lg border border-[#7a1c24]/15 bg-[#7a1c24]/10 px-3 py-1.5 text-[11px] font-semibold text-[#5c3a3e]">
            <span>Editing message</span>
            <button type="button" aria-label="Cancel editing" onClick={onCancelEdit} className="flex size-5 items-center justify-center rounded-full hover:bg-[#7a1c24]/10">
              <X className="size-3.5" />
            </button>
          </div>
        )}
        <ChatAttachmentComposer pending={pending} onChange={setPending} disabled={sending || isEditing}>
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={4000}
            placeholder={isEditing ? "Edit message…" : "Write an announcement..."}
            aria-label="Write an announcement"
            className="min-w-0 flex-1 rounded-full border border-border bg-background px-4 py-3 text-sm text-foreground outline-none focus:border-brand"
          />
          <button
            type="submit"
            disabled={sending || (!draft.trim() && pending.length === 0)}
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand text-brand-foreground hover:bg-brand-dark disabled:opacity-40"
            aria-label="Send announcement"
          >
            {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          </button>
        </ChatAttachmentComposer>
      </form>
    </div>
  );
}
