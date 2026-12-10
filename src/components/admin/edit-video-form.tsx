"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

type Video = {
  id: string;
  publicId: number;
  title: string;
  description: string;
  priceRupees: number;
  previewStartSec: number;
  previewDurationSec: number;
  allowDownload: boolean;
  showOnHomepage: boolean;
  featured: boolean;
  showRelated: boolean;
  status: string;
  categoryId: string | null;
  processingStatus: string;
  processingLabel: string;
  processingProgress: number;
  processingError: string | null;
  durationSec: number;
  thumbnailUrl?: string | null;
};

export function EditVideoForm({
  video,
  categories,
}: {
  video: Video;
  categories: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(video);

  useEffect(() => {
    if (status.processingStatus !== "PROCESSING" && status.processingStatus !== "PENDING") return;
    const timer = setInterval(async () => {
      const res = await fetch(`/api/admin/videos/${video.id}`);
      if (!res.ok) return;
      const data = await res.json();
      if (data.video) {
        setStatus((prev) => ({
          ...prev,
          processingStatus: data.video.processingStatus,
          processingLabel: data.video.processingLabel,
          processingProgress: data.video.processingProgress,
          processingError: data.video.processingError,
          durationSec: data.video.durationSec,
          thumbnailUrl: data.video.thumbnailUrl,
        }));
        if (data.video.processingStatus !== "PROCESSING") {
          router.refresh();
        }
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [status.processingStatus, video.id, router]);

  async function save(form: HTMLFormElement, next: "save" | "view" | "unpublish") {
    const data = new FormData(form);
    data.set("allowDownload", (form.elements.namedItem("allowDownload") as HTMLInputElement).checked ? "true" : "false");
    data.set("showOnHomepage", (form.elements.namedItem("showOnHomepage") as HTMLInputElement).checked ? "true" : "false");
    data.set("featured", (form.elements.namedItem("featured") as HTMLInputElement).checked ? "true" : "false");
    data.set("showRelated", (form.elements.namedItem("showRelated") as HTMLInputElement).checked ? "true" : "false");
    if (next === "unpublish") data.set("status", "UNPUBLISHED");
    setBusy(true);
    const res = await fetch(`/api/admin/videos/${video.id}`, { method: "PATCH", body: data });
    setBusy(false);
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      toast.error(json.error || "Could not save");
      return;
    }
    toast.success("Saved. Numeric short link is unchanged.");
    if (next === "view") {
      window.open(`/${video.publicId}`, "_blank");
    }
    router.refresh();
  }

  async function retry() {
    const res = await fetch(`/api/admin/videos/${video.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "retry-processing" }),
    });
    if (!res.ok) toast.error("Retry failed");
    else {
      setStatus((prev) => ({ ...prev, processingStatus: "PROCESSING", processingLabel: "Processing" }));
      toast.success("Processing restarted");
    }
  }

  const url = typeof window !== "undefined" ? `${window.location.origin}/${video.publicId}` : `/${video.publicId}`;

  return (
    <div className="space-y-8">
      <div className="rounded-xl border border-border bg-card p-4 text-sm">
        <p>
          Public URL: <span className="font-medium text-foreground">{url}</span>
        </p>
        <p className="mt-1 text-muted-foreground">
          Processing: {status.processingLabel}
          {status.processingStatus === "PROCESSING" ? ` ${status.processingProgress}%` : ""}
          {status.durationSec ? ` · Duration ${status.durationSec}s` : ""}
        </p>
        {status.processingError ? (
          <p className="mt-2 text-red-400">{status.processingError}</p>
        ) : null}
        {status.processingStatus === "FAILED" ? (
          <Button type="button" className="mt-3" onClick={retry}>
            Retry Processing
          </Button>
        ) : null}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          save(e.currentTarget, "save");
        }}
        className="space-y-4"
      >
        <div className="space-y-2">
          <Label>Title</Label>
          <Input name="title" defaultValue={video.title} required />
        </div>
        <div className="space-y-2">
          <Label>Description</Label>
          <Textarea name="description" defaultValue={video.description} />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label>Price (INR)</Label>
            <Input name="priceRupees" type="number" min={1} defaultValue={video.priceRupees} />
          </div>
          <div className="space-y-2">
            <Label>Preview start timestamp</Label>
            <Input name="previewStartSec" type="number" min={0} defaultValue={video.previewStartSec} />
          </div>
          <div className="space-y-2">
            <Label>Preview duration</Label>
            <Input name="previewDurationSec" type="number" min={1} defaultValue={video.previewDurationSec} />
          </div>
        </div>
        <div className="space-y-2">
          <Label>Category</Label>
          <select
            name="categoryId"
            defaultValue={video.categoryId || ""}
            className="h-11 w-full rounded-lg border border-input bg-[#0c0c0e] px-3 text-sm"
          >
            <option value="">None</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label>Publishing status</Label>
          <select
            name="status"
            defaultValue={video.status}
            className="h-11 w-full rounded-lg border border-input bg-[#0c0c0e] px-3 text-sm"
          >
            <option value="DRAFT">Draft</option>
            <option value="PUBLISHED">Published</option>
            <option value="UNPUBLISHED">Unpublished</option>
            <option value="ARCHIVED">Archived</option>
          </select>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Replace original video file</Label>
            <Input name="video" type="file" accept="video/mp4,video/webm,video/quicktime" />
          </div>
          <div className="space-y-2">
            <Label>Replace separate preview file</Label>
            <Input name="previewFile" type="file" accept="video/mp4,video/webm" />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label>Replace thumbnail</Label>
            <Input name="thumbnail" type="file" accept="image/jpeg,image/png,image/webp" />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="allowDownload" defaultChecked={video.allowDownload} /> Download availability
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="showOnHomepage" defaultChecked={video.showOnHomepage} /> Homepage visibility
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="showRelated" defaultChecked={video.showRelated} /> Related video visibility
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="featured" defaultChecked={video.featured} /> Featured
        </label>
        <div className="flex flex-wrap gap-2 pt-2">
          <Button type="submit" disabled={busy}>
            {busy ? "Saving..." : "Save Changes"}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={(e) => {
              const form = e.currentTarget.closest("form");
              if (form) save(form, "view");
            }}
          >
            Save and View Video
          </Button>
          <Button type="button" variant="outline" onClick={() => router.push("/admin/videos")}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={(e) => {
              const form = (e.currentTarget.form || e.currentTarget.closest("form")) as HTMLFormElement | null;
              if (form) save(form, "unpublish");
            }}
          >
            Unpublish Video
          </Button>
        </div>
      </form>
    </div>
  );
}
