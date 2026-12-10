"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import { Copy, ExternalLink } from "lucide-react";
import { toast } from "sonner";

type Category = { id: string; name: string };

export function UploadForm({
  categories,
  defaultPrice,
  defaultPreview,
}: {
  categories: Category[];
  defaultPrice: number;
  defaultPreview: number;
}) {
  const router = useRouter();
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ publicId: number; url: string } | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    data.set("allowDownload", (form.querySelector("#allowDownload") as HTMLButtonElement)?.dataset.state === "checked" ? "true" : data.get("allowDownload") ? "true" : "false");
    data.set("showOnHomepage", (form.querySelector("#showOnHomepage") as HTMLButtonElement)?.dataset.state === "checked" ? "true" : "true");
    setBusy(true);
    setProgress(5);
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/admin/videos");
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          setProgress(Math.round((event.loaded / event.total) * 90));
        }
      };
      xhr.onload = () => {
        let json: { error?: string; publicId?: number; url?: string } | null = null;
        try {
          json = JSON.parse(xhr.responseText);
        } catch {
          json = null;
        }
        if (xhr.status >= 200 && xhr.status < 300 && json?.publicId && json.url) {
          setResult({ publicId: json.publicId, url: json.url });
          setProgress(100);
          toast.success(`Published as ${json.url}`);
          resolve();
          return;
        }
        const message =
          json?.error ||
          (xhr.responseText || "").replace(/<[^>]+>/g, " ").trim().slice(0, 180) ||
          `Upload failed (${xhr.status || "network"})`;
        reject(new Error(message));
      };
      xhr.onerror = () => reject(new Error("Network error. The file may be too large for this server."));
      xhr.send(data);
    }).catch((error) => {
      toast.error(error.message);
    });
    setBusy(false);
  }

  if (result) {
    const absolute = `${window.location.origin}${result.url}`;
    return (
      <div className="space-y-4 rounded-xl border border-border bg-card p-6">
        <h2 className="text-xl font-semibold">Video created</h2>
        <p className="text-muted-foreground">
          Short link: <span className="text-foreground">{absolute}</span>
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => navigator.clipboard.writeText(absolute)}
          >
            <Copy /> Copy Link
          </Button>
          <Button asChild>
            <a href={result.url} target="_blank" rel="noreferrer">
              <ExternalLink /> Open Link
            </a>
          </Button>
          <Button variant="outline" onClick={() => router.push("/admin/videos")}>
            All videos
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="title">Video title</Label>
          <Input id="title" name="title" required maxLength={160} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="priceRupees">Price (INR)</Label>
          <Input id="priceRupees" name="priceRupees" type="number" min={1} defaultValue={defaultPrice} required />
        </div>
        <div className="space-y-2 md:col-span-2">
          <Label htmlFor="description">Description</Label>
          <Textarea id="description" name="description" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="video">Video file</Label>
          <Input id="video" name="video" type="file" accept="video/mp4,video/webm,video/quicktime" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="thumbnail">Thumbnail image</Label>
          <Input id="thumbnail" name="thumbnail" type="file" accept="image/jpeg,image/png,image/webp" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="previewFile">Separate preview file (optional)</Label>
          <Input id="previewFile" name="previewFile" type="file" accept="video/mp4,video/webm" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="categoryId">Category</Label>
          <select
            id="categoryId"
            name="categoryId"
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
          <Label htmlFor="previewStartSec">Preview start (seconds)</Label>
          <Input id="previewStartSec" name="previewStartSec" type="number" min={0} defaultValue={0} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="previewDurationSec">Preview duration (seconds)</Label>
          <Input
            id="previewDurationSec"
            name="previewDurationSec"
            type="number"
            min={1}
            defaultValue={defaultPreview}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="customPublicId">Custom numeric short-link ID</Label>
          <Input id="customPublicId" name="customPublicId" type="number" min={1000} placeholder="Auto from 1000" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="status">Status</Label>
          <select
            id="status"
            name="status"
            defaultValue="PUBLISHED"
            className="h-11 w-full rounded-lg border border-input bg-[#0c0c0e] px-3 text-sm"
          >
            <option value="DRAFT">Draft</option>
            <option value="PUBLISHED">Published</option>
          </select>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3">
          <span>Allow downloading</span>
          <input type="hidden" name="allowDownload" value="true" />
          <Switch id="allowDownload" defaultChecked />
        </label>
        <label className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3">
          <span>Show on homepage</span>
          <input type="hidden" name="showOnHomepage" value="true" />
          <Switch id="showOnHomepage" defaultChecked />
        </label>
        <label className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3 sm:col-span-2">
          <span>I confirm distribution rights for this video</span>
          <input type="hidden" name="rightsConfirmed" value="true" />
          <Switch id="rightsConfirmed" name="rightsConfirmedSwitch" required />
        </label>
      </div>

      {busy ? <Progress value={progress} /> : null}
      <Button type="submit" size="lg" disabled={busy}>
        {busy ? "Uploading..." : "Publish"}
      </Button>
    </form>
  );
}
