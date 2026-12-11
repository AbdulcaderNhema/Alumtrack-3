import { Link } from "@tanstack/react-router";
import { BellRing, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import {
  claimYearlyProfileReminderData,
  getYearlyProfileReminderStatusData,
} from "@/lib/yearly-profile-reminder.functions";

const PROFILE_URL = "/alumni/profile";
const ICON_URL = "/assets/oarcc-logo.png";
const NOTIFICATION_TITLE = "AlumTrack · Yearly Alumni Profile Update";
const NOTIFICATION_BODY =
  "It has been 1 year since your last profile update. Please review and update your employment, address, and contact details on AlumTrack.";
const REMINDER_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const LOCAL_STORAGE_PREFIX = "alumtrack:yearly-profile-reminder";

function reminderStorageKey(userId: number): string {
  return `${LOCAL_STORAGE_PREFIX}:${userId}`;
}

function readLocalLastNotified(userId: number): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = window.localStorage.getItem(reminderStorageKey(userId));
    const value = Number(raw ?? 0);
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

function writeLocalLastNotified(userId: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(reminderStorageKey(userId), String(Date.now()));
  } catch {
    // Server notification log remains the durable source when storage is blocked.
  }
}

function storedTimestamp(value: string | null): number {
  if (!value) return 0;
  try {
    const timestamp = new Date(value).getTime();
    return Number.isFinite(timestamp) ? timestamp : 0;
  } catch {
    return 0;
  }
}

function notificationPermission(): NotificationPermission {
  if (typeof window === "undefined" || !("Notification" in window)) return "default";
  return Notification.permission;
}

async function showDeviceReminder(): Promise<void> {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;

  const options: NotificationOptions = {
    body: NOTIFICATION_BODY,
    icon: ICON_URL,
    badge: ICON_URL,
    tag: "alumtrack-yearly-profile-update",
    data: { url: PROFILE_URL },
  };

  try {
    if ("serviceWorker" in navigator) {
      await navigator.serviceWorker.register("/sw.js");
      const registration = await navigator.serviceWorker.ready;
      await registration.showNotification(NOTIFICATION_TITLE, options);
      return;
    }
  } catch (error) {
    console.warn("[yearly-profile-reminder] Service worker notification failed; trying browser notification.", error);
  }

  try {
    new Notification(NOTIFICATION_TITLE, options);
  } catch (error) {
    console.warn("[yearly-profile-reminder] Device notification could not be shown.", error);
  }
}

export function YearlyProfileReminder() {
  const [reminderVisible, setReminderVisible] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>(notificationPermission);
  const [working, setWorking] = useState(false);

  const checkReminder = useCallback(async () => {
    try {
      const result = await getYearlyProfileReminderStatusData();
      if (!result.ok) return;

      setPermission(notificationPermission());
      setReminderVisible(result.due);
      if (!result.due) return;

      const lastNotified = Math.max(readLocalLastNotified(result.userId), storedTimestamp(result.lastReminderAt));
      const localWindowOpen = lastNotified === 0 || Date.now() - lastNotified >= REMINDER_WINDOW_MS;
      if (!localWindowOpen || !result.reminderWindowOpen) return;

      const claimed = await claimYearlyProfileReminderData();
      if (!claimed.ok || !claimed.claimed) return;

      writeLocalLastNotified(result.userId);
      if (notificationPermission() === "granted") await showDeviceReminder();
    } catch (error) {
      console.warn("[yearly-profile-reminder] Automatic check failed.", error);
    }
  }, []);

  useEffect(() => {
    void checkReminder();
  }, [checkReminder]);

  const enableDeviceReminders = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    setWorking(true);
    try {
      const nextPermission = await Notification.requestPermission();
      setPermission(nextPermission);
      if (nextPermission === "granted") await showDeviceReminder();
    } catch (error) {
      console.warn("[yearly-profile-reminder] Permission request failed.", error);
    } finally {
      setWorking(false);
    }
  };

  if (!reminderVisible) {
    if (permission !== "default") return null;
    return (
      <div className="mb-4 flex justify-end">
        <button
          type="button"
          onClick={() => void enableDeviceReminders()}
          disabled={working}
          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card/80 px-3 py-1.5 text-xs font-semibold text-muted-foreground shadow-xs backdrop-blur-sm hover:border-brand hover:text-brand disabled:opacity-50"
        >
          <BellRing className="size-3.5" aria-hidden="true" />
          {working ? "Enabling…" : "Enable Device Reminders"}
        </button>
      </div>
    );
  }

  return (
    <aside
      role="status"
      aria-label="Yearly Profile Update Reminder"
      className="mb-4 rounded-2xl border border-[#B08D57]/50 bg-white/80 p-4 shadow-sm backdrop-blur-md"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <BellRing className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-foreground">Yearly Profile Update Reminder</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              It has been 1 year since your last profile update. Please review and update your employment, address,
              and contact details on AlumTrack.
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {permission === "default" && (
            <button
              type="button"
              onClick={() => void enableDeviceReminders()}
              disabled={working}
              className="rounded-md border border-brand px-3 py-2 text-xs font-semibold text-brand hover:bg-brand hover:text-brand-foreground disabled:opacity-50"
            >
              {working ? "Enabling…" : "Enable Device Reminders"}
            </button>
          )}
          <Link
            to={PROFILE_URL}
            onClick={() => setReminderVisible(false)}
            className="rounded-md bg-brand px-3 py-2 text-xs font-semibold text-brand-foreground hover:bg-brand-dark"
          >
            Update Profile Now
          </Link>
          <button
            type="button"
            onClick={() => setReminderVisible(false)}
            aria-label="Dismiss yearly profile update reminder"
            className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}
