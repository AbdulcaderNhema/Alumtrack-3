import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { ImagePlus, Loader2, Megaphone } from "lucide-react";
import { toast } from "sonner";

import { AdminShell } from "@/components/admin-shell";
import { useAdminRole } from "@/hooks/use-session";
import { getHomepageBanner, saveHomepageBanner } from "@/lib/site-settings.functions";

const DEFAULT_BANNER = "/assets/hero-bg.jpg";
const MAX_BANNER_BYTES = 10 * 1024 * 1024; // 10 MB max per image

export const Route = createFileRoute("/admin/engagement")({
  head: () => ({
    meta: [
      { title: "Homepage Banner - AlumTrack Admin" },
      { name: "description", content: "Homepage banner and engagement management." },
    ],
  }),
  loader: async () => ({ bannerUrl: await getHomepageBanner() }),
  component: AdminEngagementPage,
});

function AdminEngagementPage() {
  const { bannerUrl } = Route.useLoaderData();
  const router = useRouter();
  const adminRole = useAdminRole();
  const isHead = adminRole === "head";

  const [preview, setPreview] = useState(bannerUrl || DEFAULT_BANNER);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const onPickFile = async (file: File | null) => {
    if (!file) return;
    if (file.size > MAX_BANNER_BYTES) {
      toast.error("Maximum of 10 MB per image. Choose a smaller JPG, PNG, or WEBP file.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch("/api/homepage-banner", { method: "POST", body: formData });
      const result = (await response.json()) as { ok?: boolean; message?: string; url?: string };
      if (!result.ok || !result.url) throw new Error(result.message || "Upload failed.");
      setPreview(result.url); // live preview; press Save Changes to persist
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Upload failed. Please try again.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const onSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const result = await saveHomepageBanner({ data: { url: preview } });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(result.message);
      await router.invalidate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The homepage banner could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const onReset = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const result = await saveHomepageBanner({ data: { url: null } });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setPreview(DEFAULT_BANNER);
      toast.success("Reset to default banner.");
      await router.invalidate();
    } catch {
      toast.error("Could not reset the homepage banner.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminShell title="Manage Homepage Banner">
      {isHead ? (
        <section className="rounded-lg border border-border bg-card p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <ImagePlus className="size-4 text-brand" /> Homepage Banner Image
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Head Admin only. Upload a banner image shown on the public homepage hero, or reset to
            the default graduation banner.
          </p>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="space-y-3">
              <div className="overflow-hidden rounded-lg border border-border bg-muted">
                <img
                  src={preview || DEFAULT_BANNER}
                  alt="Homepage banner preview"
                  className="aspect-[3/2] w-full object-cover"
                />
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                disabled={uploading}
                onChange={(event) => void onPickFile(event.target.files?.[0] ?? null)}
                className="w-full text-xs text-muted-foreground file:mr-3 file:rounded-md file:border file:border-brand file:bg-brand/5 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-brand"
              />
              <p className="text-[11px] text-muted-foreground">
                Accepted formats: JPG, PNG, WEBP · Max size: 10 MB
              </p>
              {uploading && (
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin" /> Uploading…
                </p>
              )}
            </div>
            <div className="space-y-3">
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Banner image URL
                <input
                  value={preview}
                  onChange={(event) => setPreview(event.target.value)}
                  placeholder={DEFAULT_BANNER}
                  className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:border-brand"
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={saving || uploading}
                  onClick={() => void onSave()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-brand px-4 py-2.5 text-sm font-semibold text-brand-foreground hover:bg-brand-dark disabled:opacity-50"
                >
                  {saving ? <Loader2 className="size-4 animate-spin" /> : <Megaphone className="size-4" />}
                  Save Changes
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void onReset()}
                  className="rounded-md border border-border px-4 py-2.5 text-sm font-semibold text-foreground hover:border-brand disabled:opacity-50"
                >
                  Reset to Default
                </button>
              </div>
            </div>
          </div>
        </section>
      ) : (
        <p className="rounded-lg border border-border bg-card p-4 text-xs text-muted-foreground">
          Homepage Banner Image is available to Head Admins only.
        </p>
      )}
    </AdminShell>
  );
}
