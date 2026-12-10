"use client";

import { useState } from "react";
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
  status: string;
  categoryId: string | null;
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

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    const res = await fetch(`/api/admin/videos/${video.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: form.get("title"),
        description: form.get("description"),
        priceRupees: Number(form.get("priceRupees")),
        previewStartSec: Number(form.get("previewStartSec")),
        previewDurationSec: Number(form.get("previewDurationSec")),
        allowDownload: form.get("allowDownload") === "on",
        showOnHomepage: form.get("showOnHomepage") === "on",
        featured: form.get("featured") === "on",
        status: form.get("status"),
        regeneratePreview: form.get("regeneratePreview") === "on",
      }),
    });
    setBusy(false);
    if (!res.ok) toast.error("Could not save");
    else {
      toast.success("Saved");
      router.refresh();
    }
  }

  async function replace(kind: "video" | "thumbnail", file: File) {
    const data = new FormData();
    data.set("action", kind === "video" ? "replace-video" : "replace-thumbnail");
    data.set(kind === "video" ? "video" : "thumbnail", file);
    const res = await fetch(`/api/admin/videos/${video.id}`, { method: "PATCH", body: data });
    if (!res.ok) toast.error("Replace failed");
    else toast.success(kind === "video" ? "Video replaced. Processing started." : "Thumbnail replaced.");
  }

  const url = typeof window !== "undefined" ? `${window.location.origin}/${video.publicId}` : `/${video.publicId}`;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" onClick={() => navigator.clipboard.writeText(url)}>
          Copy Link
        </Button>
        <Button asChild>
          <a href={`/${video.publicId}`} target="_blank" rel="noreferrer">
            Open Link
          </a>
        </Button>
      </div>
      <form onSubmit={save} className="space-y-4">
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
            <Label>Preview start</Label>
            <Input name="previewStartSec" type="number" min={0} defaultValue={video.previewStartSec} />
          </div>
          <div className="space-y-2">
            <Label>Preview duration</Label>
            <Input name="previewDurationSec" type="number" min={1} defaultValue={video.previewDurationSec} />
          </div>
        </div>
        <div className="space-y-2">
          <Label>Status</Label>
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
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="allowDownload" defaultChecked={video.allowDownload} /> Allow download
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="showOnHomepage" defaultChecked={video.showOnHomepage} /> Show on homepage
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="featured" defaultChecked={video.featured} /> Featured
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="regeneratePreview" /> Regenerate preview from original
        </label>
        <Button disabled={busy}>{busy ? "Saving..." : "Save changes"}</Button>
      </form>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label>Replace video</Label>
          <Input type="file" accept="video/*" onChange={(e) => e.target.files?.[0] && replace("video", e.target.files[0])} />
        </div>
        <div className="space-y-2">
          <Label>Replace thumbnail</Label>
          <Input type="file" accept="image/*" onChange={(e) => e.target.files?.[0] && replace("thumbnail", e.target.files[0])} />
        </div>
      </div>
      {categories.length ? <p className="text-xs text-muted-foreground">{categories.length} categories available.</p> : null}
    </div>
  );
}
