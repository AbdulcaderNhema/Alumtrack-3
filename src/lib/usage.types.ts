/**
 * System usage data for /admin/usage. Counters are computed live from the
 * `sessions` + `users` tables (no static values); access logs come from
 * session creations (logins) joined to rosters and profile locations.
 */
export type AccessLogEntry = {
  id: string;
  /** `access_logs.user_id` (null when the account was removed); used for distinct-user counts. */
  userId: string | null;
  user: string;
  role: "Alumni" | "Admin";
  action: "Login" | "Logout";
  date: string;
  clock: string;
  stamp: string;
  where: string;
  active: boolean;
};

export type SystemUsageData = {
  activeSessions: number;
  loginsToday: number;
  regionsWithActivity: number;
  overseasSessions: number;
  /** True only for Head Admins - detailed login/logout rows are Head-only. */
  canViewAccessLogs: boolean;
  /** Login events in `access_logs` from the last 7 days. */
  loginsLast7Days: number;
  /** True total of all stored access logs (never trimmed or capped). */
  totalAccessLogs: number;
  /** All stored access logs, newest first. Head Admin only; preview slices locally. */
  accessLogs: AccessLogEntry[];
};

export type SystemUsageResult =
  { ok: true; usage: SystemUsageData } | { ok: false; message: string };
