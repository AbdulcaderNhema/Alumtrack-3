import { createServerFn } from "@tanstack/react-start";

import {
  claimYearlyProfileReminder,
  getYearlyProfileReminderStatus,
  sendYearlyProfileUpdateReminders,
} from "./yearly-profile-reminder.server";

export const getYearlyProfileReminderStatusData = createServerFn({ method: "GET" }).handler(async () =>
  getYearlyProfileReminderStatus(),
);

export const claimYearlyProfileReminderData = createServerFn({ method: "POST" }).handler(async () =>
  claimYearlyProfileReminder("automatic"),
);

export const sendYearlyProfileUpdateRemindersData = createServerFn({ method: "POST" }).handler(async () =>
  sendYearlyProfileUpdateReminders(),
);
