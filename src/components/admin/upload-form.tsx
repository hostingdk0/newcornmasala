"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import { Copy, ExternalLink, Pencil, Plus, ListVideo } from "lucide-react";
import { formatDurationLong, formatInrFromPaise } from "@/lib/utils";
import { toast } from "sonner";

type Category = { id: string; name: string };

type UploadResult = {
  id: string;
  publicId: number;
  url: string;
  title: string;
  pricePaise: number;
  previewDurationSec: number;
};

type VideoStatus = {
  title: string;
  pricePaise: number;
  durationSec: number;
  previewDurationSec: number;
  processingStatus: string;
  processingLabel: string;
  processingProgress: number;
  processingError: string | null;
  status: string;
  thumbnailUrl: string | null;
  url: string;
};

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
  const [result, setResult] = useState<UploadResult | null>(null);
  const [status, setStatus] = useState<VideoStatus | null>(null);

  useEffect(() => {
    if (!result?.id) return;
    let stop = false;
    async function poll() {
      const res = await fetch(`/api/admin/videos/${result!.id}`);
      if (!res.ok || stop) return;
      const data = await res.json();
      setStatus(data.video);
      if (data.video?.processingStatus === "PROCESSING" || data.video?.processingStatus === "PENDING") {
        setTimeout(poll, 2000);
      }
    }
    poll();
    return () => {
      stop = true;
    };
  }, [result]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    data.set("allowDownload", (form.querySelector("#allowDownload") as HTMLButtonElement)?.dataset.state === "checked" ? "true" : "false");
    data.set("showOnHomepage", (form.querySelector("#showOnHomepage") as HTMLButtonElement)?.dataset.state === "checked" ? "true" : "false");
    data.set("showRelated", (form.querySelector("#showRelated") as HTMLButtonElement)?.dataset.state === "checked" ? "true" : "false");
    data.set("featured", (form.querySelector("#featured") as HTMLButtonElement)?.dataset.state === "checked" ? "true" : "false");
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
        let json: { error?: string } & Partial<UploadResult> | null = null;
        try {
          json = JSON.parse(xhr.responseText);
        } catch {
          json = null;
        }
        if (xhr.status >= 200 && xhr.status < 300 && json?.publicId && json.url && json.id) {
          setResult({
            id: json.id,
            publicId: json.publicId,
            url: json.url,
            title: json.title || "",
            pricePaise: json.pricePaise || 0,
            previewDurationSec: json.previewDurationSec || defaultPreview,
          });
          setProgress(100);
          toast.success(`Saved as ${json.url}`);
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
    const processing = status?.processingStatus || "PROCESSING";
    const ready = processing === "READY";
    return (
      <div className="space-y-5 rounded-xl border border-border bg-card p-6">
        <div className="flex flex-col gap-4 sm:flex-row">
          <div className="aspect-video w-full overflow-hidden rounded-lg bg-[#09090B] sm:h-28 sm:w-48 sm:flex-none sm:aspect-auto">
            {status?.thumbnailUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={status.thumbnailUrl} alt="" className="h-full w-full object-cover" />
            ) : null}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-semibold">{status?.title || result.title}</h2>
            <dl className="mt-3 grid gap-1 text-sm text-muted-foreground">
              <div>Full video duration: {formatDurationLong(status?.durationSec || 0)}</div>
              <div>Preview duration: {status?.previewDurationSec || result.previewDurationSec}s</div>
              <div>Price: {formatInrFromPaise(status?.pricePaise || result.pricePaise)}</div>
              <div>
                Processing: {status?.processingLabel || processing}
                {processing === "PROCESSING" ? ` ${status?.processingProgress || 0}%` : ""}
              </div>
              <div>Publishing: {status?.status || "PUBLISHED"}</div>
              <div>Short link: {absolute}</div>
            </dl>
            {processing === "FAILED" && status?.processingError ? (
              <p className="mt-3 text-sm text-red-400">{status.processingError}</p>
            ) : null}
            {!ready ? (
              <p className="mt-3 text-sm text-amber-400">
                Preview is still processing. Do not share as ready until processing completes.
              </p>
            ) : (
              <p className="mt-3 text-sm text-emerald-400">Video Ready</p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={() => navigator.clipboard.writeText(absolute)}>
            <Copy /> Copy Link
          </Button>
          <Button asChild>
            <a href={result.url} target="_blank" rel="noreferrer">
              <ExternalLink /> Open Link
            </a>
          </Button>
          <Button variant="outline" onClick={() => router.push(`/admin/videos/${result.id}`)}>
            <Pencil /> Edit Video
          </Button>
          <Button variant="outline" onClick={() => window.location.reload()}>
            <Plus /> Upload Another Video
          </Button>
          <Button variant="outline" onClick={() => router.push("/admin/videos")}>
            <ListVideo /> All Videos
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
        <label className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3">
          <span>Show related videos</span>
          <input type="hidden" name="showRelated" value="true" />
          <Switch id="showRelated" defaultChecked />
        </label>
        <label className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3">
          <span>Featured</span>
          <Switch id="featured" />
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
