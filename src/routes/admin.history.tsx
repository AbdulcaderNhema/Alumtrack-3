import { createFileRoute, redirect } from "@tanstack/react-router";

/** Backwards-compatible OARCC history URL. */
export const Route = createFileRoute("/admin/history")({
  beforeLoad: () => {
    throw redirect({ to: "/admin/activity-history" });
  },
  component: () => null,
});
