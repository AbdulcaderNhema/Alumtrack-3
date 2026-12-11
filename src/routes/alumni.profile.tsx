import { createFileRoute, redirect } from "@tanstack/react-router";

/** Backwards-compatible OARCC alumni profile URL used by notifications and reminders. */
export const Route = createFileRoute("/alumni/profile")({
  beforeLoad: () => {
    throw redirect({ to: "/profile" });
  },
  component: () => null,
});
