"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Copy,
  ExternalLink,
  ListVideo,
  Pencil,
  Plus,
  Share2,
  Sparkles,
  WandSparkles,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { VideoDropzone } from "@/components/admin/media/video-dropzone";
import { ImageDropzone } from "@/components/admin/media/image-dropzone";
import {
  formatDuration,
  formatDurationLong,
  formatInrFromPaise,
} from "@/lib/utils";
import type { ImageMeta, VideoMeta } from "@/lib/media-meta";
import { toast } from "sonner";
import { uploadFileInChunks } from "@/lib/chunked-upload";

type Category = { id: string; name: string; active?: boolean };

type ThumbnailOption = { id: string; atSec: number; url: string };

export type StudioExisting = {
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
  thumbnailUrl: string | null;
  thumbnailOptions?: ThumbnailOption[];
  selectedOptionId?: string | null;
  previewUrl: string | null;
  originalUrl: string | null;
  originalName: string | null;
  originalSize: number | null;
  previewName: string | null;
  thumbnailName: string | null;
};

type UploadResult = {
  id: string;
  publicId: number;
  url: string;
  title: string;
  pricePaise: number;
  previewDurationSec: number;
};

type Props = {
  mode: "create" | "edit";
  categories: Category[];
  defaultPrice: number;
  defaultPreview: number;
  nextPublicId: number;
  siteOrigin: string;
  maxVideoBytes: number;
  maxImageBytes: number;
  existing?: StudioExisting | null;
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-[#2C2C30] bg-[#141416] p-4 md:p-5">
      <h2 className="mb-4 text-sm font-semibold tracking-wide text-white">{title}</h2>
      {children}
    </section>
  );
}

export function VideoStudioForm({
  mode,
  categories,
  defaultPrice,
  defaultPreview,
  nextPublicId,
  siteOrigin,
  maxVideoBytes,
  maxImageBytes,
  existing = null,
}: Props) {
  const router = useRouter();
  const xhrRef = useRef<XMLHttpRequest | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const chunkIdRef = useRef<string | null>(null);
  const host = useMemo(() => {
    try {
      return new URL(siteOrigin).host.replace(/^www\./, "");
    } catch {
      return "masalacorn.com";
    }
  }, [siteOrigin]);

  const [title, setTitle] = useState(existing?.title || "");
  const [priceRupees, setPriceRupees] = useState(existing?.priceRupees ?? defaultPrice);
  const [description, setDescription] = useState(existing?.description || "");
  const [categoryId, setCategoryId] = useState(existing?.categoryId || "");
  const [previewStartSec, setPreviewStartSec] = useState(existing?.previewStartSec || 0);
  const [previewDurationSec, setPreviewDurationSec] = useState(
    existing?.previewDurationSec || defaultPreview,
  );
  const [customPublicId, setCustomPublicId] = useState("");
  const [allowDownload, setAllowDownload] = useState(existing?.allowDownload ?? true);
  const [showOnHomepage, setShowOnHomepage] = useState(existing?.showOnHomepage ?? true);
  const [showRelated, setShowRelated] = useState(existing?.showRelated ?? true);
  const [featured, setFeatured] = useState(existing?.featured ?? false);
  const [rights, setRights] = useState(Boolean(existing));
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [testOpen, setTestOpen] = useState(false);
  const [previewMode, setPreviewMode] = useState<"auto" | "custom">("auto");
  const [autoThumb, setAutoThumb] = useState(!existing?.thumbnailUrl);

  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoMeta, setVideoMeta] = useState<VideoMeta | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [thumbFile, setThumbFile] = useState<File | null>(null);
  const [thumbMeta, setThumbMeta] = useState<ImageMeta | null>(null);
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const [previewMeta, setPreviewMeta] = useState<VideoMeta | null>(null);
  const [previewObjectUrl, setPreviewObjectUrl] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [upload, setUpload] = useState<{
    percent: number;
    loaded: number;
    total: number;
    speedBps: number;
    etaSec: number;
  } | null>(null);
  const [uploaded, setUploaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingStatus, setPendingStatus] = useState<"DRAFT" | "PUBLISHED">("PUBLISHED");
  const [result, setResult] = useState<UploadResult | null>(null);
  const [processing, setProcessing] = useState(existing?.processingStatus || "");
  const [processingLabel, setProcessingLabel] = useState(existing?.processingLabel || "");
  const [processingProgress, setProcessingProgress] = useState(existing?.processingProgress || 0);
  const [processingError, setProcessingError] = useState(existing?.processingError || null);
  const [thumbExistingUrl, setThumbExistingUrl] = useState(existing?.thumbnailUrl || null);
  const [thumbOptions, setThumbOptions] = useState<ThumbnailOption[]>(existing?.thumbnailOptions || []);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(existing?.selectedOptionId || null);

  const durationSec = videoMeta?.durationSec || existing?.durationSec || 0;
  const previewEnd = previewStartSec + previewDurationSec;
  const publicId = existing?.publicId || Number(customPublicId) || nextPublicId;
  const hasOriginal = Boolean(videoFile || existing?.originalUrl);
  const canPublish =
    Boolean(title.trim()) &&
    hasOriginal &&
    !busy &&
    (mode === "edit" || Boolean(videoFile)) &&
    (processing !== "PROCESSING" || mode === "create");

  useEffect(() => {
    const id = result?.id || existing?.id;
    if (!id) return;
    if (processing !== "PROCESSING" && processing !== "PENDING" && processing !== "UPLOADING") return;
    let stop = false;
    async function poll() {
      const res = await fetch(`/api/admin/videos/${id}`);
      if (!res.ok || stop) return;
      const data = await res.json();
      if (!data.video) return;
      setProcessing(data.video.processingStatus);
      setProcessingLabel(data.video.processingLabel);
      setProcessingProgress(data.video.processingProgress);
      setProcessingError(data.video.processingError);
      if (data.video.thumbnailUrl) setThumbExistingUrl(data.video.thumbnailUrl);
      if (Array.isArray(data.video.thumbnailOptions)) setThumbOptions(data.video.thumbnailOptions);
      if (data.video.selectedOptionId) setSelectedOptionId(data.video.selectedOptionId);
      if (
        data.video.processingStatus === "PROCESSING" ||
        data.video.processingStatus === "PENDING" ||
        data.video.processingStatus === "UPLOADING"
      ) {
        setTimeout(poll, 2000);
      }
    }
    poll();
    return () => {
      stop = true;
    };
  }, [result?.id, existing?.id, processing]);

  function assignVideo(file: File | null, meta: VideoMeta | null, url: string | null) {
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    chunkIdRef.current = null;
    setVideoFile(file);
    setVideoMeta(meta);
    setVideoUrl(url);
    setUploaded(false);
    setError(null);
  }

  function assignThumb(file: File | null, meta: ImageMeta | null, url: string | null) {
    if (thumbUrl) URL.revokeObjectURL(thumbUrl);
    setThumbFile(file);
    setThumbMeta(meta);
    setThumbUrl(url);
    if (file) setAutoThumb(false);
  }

  function assignPreview(file: File | null, meta: VideoMeta | null, url: string | null) {
    if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
    setPreviewFile(file);
    setPreviewMeta(meta);
    setPreviewObjectUrl(url);
  }

  async function selectGeneratedThumb(option: ThumbnailOption) {
    const id = result?.id || existing?.id;
    if (!id) {
      setSelectedOptionId(option.id);
      setThumbExistingUrl(option.url);
      return;
    }
    const res = await fetch(`/api/admin/videos/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "select-thumbnail", assetId: option.id }),
    });
    if (!res.ok) {
      toast.error("Could not select thumbnail.");
      return;
    }
    setSelectedOptionId(option.id);
    setThumbExistingUrl(option.url);
    toast.success("Thumbnail selected");
  }

  async function regenerateThumbs() {
    const id = result?.id || existing?.id;
    if (!id) {
      toast.error("Upload the video first, then regenerate thumbnails.");
      return;
    }
    const res = await fetch(`/api/admin/videos/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "regenerate-thumbnails" }),
    });
    if (!res.ok) {
      toast.error("Could not regenerate thumbnails.");
      return;
    }
    setProcessing("PROCESSING");
    setProcessingLabel("Processing");
    toast.success("Generating thumbnails…");
  }

  function buildFormData(status: "DRAFT" | "PUBLISHED") {
    const data = new FormData();
    data.set("title", title.trim());
    data.set("description", description);
    data.set("priceRupees", String(priceRupees || defaultPrice));
    data.set("previewStartSec", String(previewStartSec));
    data.set("previewDurationSec", String(previewDurationSec));
    data.set("categoryId", categoryId);
    data.set("status", status);
    data.set("allowDownload", allowDownload ? "true" : "false");
    data.set("showOnHomepage", showOnHomepage ? "true" : "false");
    data.set("showRelated", showRelated ? "true" : "false");
    data.set("featured", featured ? "true" : "false");
    data.set("rightsConfirmed", "true");
    data.set("generatePreview", previewMode === "auto" ? "true" : "false");
    data.set("generateThumbnail", autoThumb && !thumbFile ? "true" : "false");
    if (mode === "create" && customPublicId) data.set("customPublicId", customPublicId);
    if (thumbFile) data.set("thumbnail", thumbFile);
    if (previewMode === "custom" && previewFile) data.set("previewFile", previewFile);
    return data;
  }

  function validate(status: "DRAFT" | "PUBLISHED", rightsOk = false) {
    if (!title.trim()) {
      toast.error("Enter a video title.");
      return false;
    }
    if (mode === "create" && !videoFile) {
      toast.error("Select a video file.");
      return false;
    }
    if (mode === "edit" && !existing?.originalUrl && !videoFile) {
      toast.error("This video is missing an original file.");
      return false;
    }
    if (durationSec > 0 && previewEnd > durationSec) {
      toast.error("Preview range exceeds the original video duration.");
      return false;
    }
    if (previewMode === "custom" && mode === "create" && !previewFile && !existing?.previewUrl) {
      toast.error("Upload a custom preview or switch to auto-generate.");
      return false;
    }
    if (status === "PUBLISHED" && !rights && !rightsOk) {
      setConfirmOpen(true);
      return false;
    }
    return true;
  }

  function send(status: "DRAFT" | "PUBLISHED", rightsOk = false) {
    setPendingStatus(status);
    if (!validate(status, rightsOk)) {
      return;
    }
    const data = buildFormData(status);
    const url = mode === "create" ? "/api/admin/videos" : `/api/admin/videos/${existing!.id}`;
    const method = mode === "create" ? "POST" : "PATCH";
    setBusy(true);
    setError(null);
    setUploaded(false);
    setUpload({ percent: 0, loaded: 0, total: videoFile?.size || 1, speedBps: 0, etaSec: 0 });
    abortRef.current = new AbortController();

    void (async () => {
      try {
        if (videoFile) {
          const chunkId = await uploadFileInChunks(
            videoFile,
            (state) => setUpload(state),
            abortRef.current?.signal,
            chunkIdRef.current,
          );
          chunkIdRef.current = chunkId;
          data.set("chunkUploadId", chunkId);
        }
      } catch (error) {
        if ((error as DOMException).name === "AbortError") {
          setBusy(false);
          setError("Upload cancelled.");
          return;
        }
        setBusy(false);
        const message = error instanceof Error ? error.message : "Upload failed";
        setError(message);
        toast.error(message);
        return;
      }

    const xhr = new XMLHttpRequest();
    xhrRef.current = xhr;
    xhr.open(method, url);
    let lastLoaded = 0;
    let lastTime = Date.now();
    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable) return;
      if (videoFile) return;
      const now = Date.now();
      const dt = Math.max((now - lastTime) / 1000, 0.2);
      const speedBps = (event.loaded - lastLoaded) / dt;
      lastLoaded = event.loaded;
      lastTime = now;
      const remaining = event.total - event.loaded;
      setUpload({
        percent: Math.round((event.loaded / event.total) * 100),
        loaded: event.loaded,
        total: event.total,
        speedBps,
        etaSec: speedBps > 0 ? remaining / speedBps : 0,
      });
    };
    xhr.onload = () => {
      setBusy(false);
      xhrRef.current = null;
      let json: { error?: string } & Partial<UploadResult> | null = null;
      try {
        json = JSON.parse(xhr.responseText);
      } catch {
        json = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        setUploaded(true);
        setUpload((prev) => (prev ? { ...prev, percent: 100, loaded: prev.total } : prev));
        if (mode === "create" && json?.id && json.publicId && json.url) {
          setResult({
            id: json.id,
            publicId: json.publicId,
            url: json.url,
            title: json.title || title,
            pricePaise: json.pricePaise || Math.round(priceRupees * 100),
            previewDurationSec: json.previewDurationSec || previewDurationSec,
          });
          setProcessing("PROCESSING");
          setProcessingLabel("Processing");
          toast.success(`Saved as ${json.url}`);
          return;
        }
        toast.success("Saved. Numeric short link is unchanged.");
        if (json && "video" in json) setProcessing("PROCESSING");
        router.refresh();
        return;
      }
      const message =
        json?.error ||
        (xhr.responseText || "").replace(/<[^>]+>/g, " ").trim().slice(0, 180) ||
        `Upload failed (${xhr.status || "network"})`;
      setError(message);
      toast.error(message);
    };
    xhr.onerror = () => {
      setBusy(false);
      xhrRef.current = null;
      const message = "Network error. The file may be too large for this server.";
      setError(message);
      toast.error(message);
    };
    xhr.onabort = () => {
      setBusy(false);
      xhrRef.current = null;
      setError("Upload cancelled.");
    };
    xhr.send(data);
    })();
  }

  if (result) {
    const absolute = `${siteOrigin}${result.url}`;
    const ready = processing === "READY";
    return (
      <div className="space-y-5 rounded-xl border border-[#2C2C30] bg-[#141416] p-5">
        <div className="flex flex-col gap-4 sm:flex-row">
          <div className="aspect-video w-full overflow-hidden rounded-lg bg-[#09090B] sm:h-28 sm:w-48 sm:flex-none sm:aspect-auto">
            {thumbExistingUrl || thumbUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbUrl || thumbExistingUrl || ""} alt="" className="h-full w-full object-cover" />
            ) : null}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-semibold">{result.title}</h2>
            <dl className="mt-3 grid gap-1 text-sm text-[#A1A1AA]">
              <div>Full video duration: {formatDurationLong(durationSec)}</div>
              <div>Preview duration: {result.previewDurationSec}s</div>
              <div>Price: {formatInrFromPaise(result.pricePaise)}</div>
              <div>
                Processing: {processingLabel || processing}
                {processing === "PROCESSING" ? ` ${processingProgress}%` : ""}
              </div>
              <div>Publishing: {pendingStatus}</div>
              <div>Short link: {absolute}</div>
            </dl>
            {processing === "FAILED" && processingError ? (
              <p className="mt-3 text-sm text-red-400">{processingError}</p>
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
          <Button
            type="button"
            variant="secondary"
            onClick={async () => {
              if (navigator.share) {
                await navigator.share({ title: result.title, url: absolute }).catch(() => {});
                return;
              }
              await navigator.clipboard.writeText(absolute);
              toast.success("Link copied");
            }}
          >
            <Share2 /> Share Link
          </Button>
          <Button
            type="button"
            onClick={() => window.open(absolute, "_blank", "noopener,noreferrer")}
          >
            <ExternalLink /> Open Video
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

  const testSrc = previewObjectUrl || videoUrl || existing?.previewUrl || existing?.originalUrl || null;

  return (
    <form
      className="space-y-4 pb-24"
      onSubmit={(e) => {
        e.preventDefault();
        send(mode === "edit" && existing?.status !== "PUBLISHED" ? "DRAFT" : "PUBLISHED");
      }}
    >
      <Section title="Media Upload">
        <VideoDropzone
          variant="hero"
          label="Drag & drop your video here"
          hint="or tap to choose from your gallery"
          maxBytes={maxVideoBytes}
          file={videoFile}
          meta={videoMeta}
          objectUrl={videoUrl}
          existingUrl={existing?.originalUrl}
          existingName={existing?.originalName}
          existingSize={existing?.originalSize}
          existingDuration={existing?.durationSec}
          onSelect={assignVideo}
          uploading={busy}
          upload={upload}
          uploaded={uploaded}
          error={error}
          onRetry={() => send(pendingStatus)}
          onCancel={() => {
            abortRef.current?.abort();
            xhrRef.current?.abort();
          }}
        />

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-medium text-[#A1A1AA]">Custom thumbnail (optional)</p>
            <ImageDropzone
              file={thumbFile}
              meta={thumbMeta}
              objectUrl={thumbUrl}
              existingUrl={thumbFile ? null : thumbExistingUrl}
              existingName={existing?.thumbnailName}
              maxBytes={maxImageBytes}
              onSelect={assignThumb}
            />
            <p className="mt-2 text-xs text-[#A1A1AA]">
              Leave empty to auto-generate six options from the preview.
            </p>
          </div>
          <div>
            <p className="mb-2 text-xs font-medium text-[#A1A1AA]">Preview video</p>
            <div className="mb-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPreviewMode("auto")}
                className={`h-9 min-h-0 rounded-lg border text-xs ${previewMode === "auto" ? "border-[#FF7A00] text-white" : "border-[#2C2C30] text-[#A1A1AA]"}`}
              >
                Auto-generate
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode("custom")}
                className={`h-9 min-h-0 rounded-lg border text-xs ${previewMode === "custom" ? "border-[#FF7A00] text-white" : "border-[#2C2C30] text-[#A1A1AA]"}`}
              >
                Upload custom
              </button>
            </div>
            {previewMode === "auto" ? (
              <div className="flex min-h-[140px] flex-col items-center justify-center rounded-xl border border-dashed border-[#2C2C30] bg-[#0c0c0e] px-3 text-center">
                <span className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-[#FF7A00]/12 text-[#FF7A00]">
                  <WandSparkles className="h-5 w-5" />
                </span>
                <p className="text-sm font-medium text-white">Auto-generate</p>
                <p className="mt-1 text-xs text-[#A1A1AA]">From original video</p>
              </div>
            ) : (
              <VideoDropzone
                variant="compact"
                label="Drag & drop preview video"
                hint="or click to browse"
                maxBytes={maxVideoBytes}
                file={previewFile}
                meta={previewMeta}
                objectUrl={previewObjectUrl}
                existingUrl={existing?.previewUrl}
                existingName={existing?.previewName}
                existingDuration={existing?.previewDurationSec}
                onSelect={assignPreview}
              />
            )}
          </div>
        </div>
      </Section>

      <Section title="Thumbnail options">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-[#A1A1AA]">
            Six frames from the preview. Select one or upload a custom image above.
          </p>
          <Button
            type="button"
            variant="secondary"
            className="h-9 min-h-0"
            onClick={regenerateThumbs}
            disabled={busy || processing === "PROCESSING"}
          >
            Regenerate Thumbnails
          </Button>
        </div>
        {thumbOptions.length === 0 ? (
          <p className="rounded-lg border border-dashed border-[#2C2C30] px-3 py-6 text-center text-sm text-[#A1A1AA]">
            {processing === "PROCESSING" || processing === "PENDING"
              ? "Generating thumbnail options…"
              : "Thumbnails appear here after the video is processed."}
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            {thumbOptions.map((option) => {
              const selected = selectedOptionId === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => selectGeneratedThumb(option)}
                  className={`min-h-0 overflow-hidden rounded-xl border-2 bg-[#0c0c0e] text-left ${
                    selected ? "border-[#FF7A00]" : "border-transparent"
                  }`}
                >
                  <span className="relative block aspect-video">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={option.url} alt="" className="h-full w-full object-cover" />
                    {selected ? (
                      <span className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#FF7A00]">
                        <Check className="h-3.5 w-3.5 text-white" />
                      </span>
                    ) : null}
                  </span>
                  <span className="block px-2 py-1.5 text-center text-xs text-[#A1A1AA]">
                    {formatDuration(option.atSec)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </Section>

      <Section title="Video Information">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="title">Video title</Label>
            <Input
              id="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Enter video title"
              maxLength={160}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="priceRupees">Price (INR)</Label>
            <div className="relative">
              <span className="absolute top-1/2 left-3 -translate-y-1/2 text-sm text-[#A1A1AA]">₹</span>
              <Input
                id="priceRupees"
                type="number"
                min={1}
                value={priceRupees}
                onChange={(e) => setPriceRupees(Number(e.target.value))}
                className="pl-7"
              />
            </div>
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="description">Description</Label>
            <Textarea
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Enter video description…"
            />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="categoryId">Category</Label>
            <select
              id="categoryId"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="h-11 w-full rounded-lg border border-input bg-[#0c0c0e] px-3 text-base md:text-sm"
            >
              <option value="">None</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.active === false ? `${c.name} (inactive)` : c.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Section>

      <Section title="Preview Settings">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Start time (seconds)</Label>
            <Input
              type="number"
              min={0}
              value={previewStartSec}
              onChange={(e) => setPreviewStartSec(Number(e.target.value))}
            />
          </div>
          <div className="space-y-2">
            <Label>Duration (seconds)</Label>
            <Input
              type="number"
              min={1}
              max={120}
              value={previewDurationSec}
              onChange={(e) => setPreviewDurationSec(Number(e.target.value))}
            />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#A1A1AA]">
          <p>
            Full video: {durationSec ? formatDuration(durationSec) : "—"} · Preview{" "}
            {formatDuration(previewStartSec)} – {formatDuration(previewEnd)}
            {durationSec > 0 && previewEnd > durationSec ? (
              <span className="ml-2 text-red-400">Range exceeds video duration</span>
            ) : null}
          </p>
          <button
            type="button"
            onClick={() => {
              if (!testSrc) {
                toast.error("Select a video first.");
                return;
              }
              setTestOpen(true);
            }}
            className="inline-flex h-9 min-h-0 items-center gap-1.5 rounded-lg border border-[#2C2C30] px-3 text-xs font-medium text-white"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#FF7A00]" />
            Test Preview
          </button>
        </div>
      </Section>

      <Section title="Publishing Settings">
        {mode === "create" ? (
          <div className="space-y-2">
            <Label>Custom numeric short-link ID</Label>
            <Input
              type="number"
              min={1000}
              placeholder={`Auto from ${nextPublicId}`}
              value={customPublicId}
              onChange={(e) => setCustomPublicId(e.target.value)}
            />
          </div>
        ) : null}
        <div className="mt-3 flex items-center justify-between rounded-lg bg-[#0c0c0e] px-3 py-2.5">
          <div>
            <p className="text-[11px] text-[#A1A1AA]">Generated short link</p>
            <p className="text-sm font-medium text-[#FF7A00]">
              {host}/{publicId}
            </p>
          </div>
          <button
            type="button"
            aria-label="Copy short link"
            onClick={() => {
              navigator.clipboard.writeText(`${siteOrigin}/${publicId}`);
              toast.success("Link copied");
            }}
            className="inline-flex h-8 w-8 min-h-0 items-center justify-center text-[#A1A1AA]"
          >
            <Copy className="h-4 w-4" />
          </button>
        </div>
        {mode === "edit" ? (
          <p className="mt-2 text-xs text-[#A1A1AA]">The numeric public URL stays {existing?.publicId}.</p>
        ) : null}
        <div className="mt-4 space-y-3">
          <ToggleRow label="Allow downloading" checked={allowDownload} onChange={setAllowDownload} />
          <ToggleRow label="Show on homepage" checked={showOnHomepage} onChange={setShowOnHomepage} />
          <ToggleRow label="Show related videos" checked={showRelated} onChange={setShowRelated} />
          <ToggleRow label="Featured" checked={featured} onChange={setFeatured} />
        </div>
        {mode === "edit" && processingError ? (
          <p className="mt-3 text-sm text-red-400">{processingError}</p>
        ) : null}
        {mode === "edit" && processing === "FAILED" ? (
          <Button
            type="button"
            className="mt-3"
            onClick={async () => {
              const res = await fetch(`/api/admin/videos/${existing!.id}`, {
                method: "PATCH",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ action: "retry-processing" }),
              });
              if (!res.ok) toast.error("Retry failed");
              else {
                setProcessing("PROCESSING");
                setProcessingLabel("Processing");
                toast.success("Processing restarted");
              }
            }}
          >
            Retry Processing
          </Button>
        ) : null}
      </Section>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[#2C2C30] bg-[#09090B]/95 px-3 pt-3 backdrop-blur md:sticky md:inset-x-auto md:-mx-8 md:px-8 pb-[max(0.75rem,env(safe-area-inset-bottom),env(keyboard-inset-height,0px))]">
        <div className="mx-auto flex max-w-5xl gap-2">
          <Button
            type="button"
            variant="secondary"
            className="min-h-12 flex-1"
            disabled={busy || (mode === "create" && !videoFile)}
            onClick={() => send("DRAFT")}
          >
            Save Draft
          </Button>
          <Button
            type="submit"
            className="min-h-12 flex-1"
            disabled={!canPublish || Boolean(durationSec && previewEnd > durationSec)}
          >
            {busy ? "Uploading…" : mode === "edit" ? "Save Changes" : "Publish Video"}
          </Button>
        </div>
      </div>

      {confirmOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#1C1C20] p-5">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-lg font-semibold">Confirm publishing</h3>
              <button type="button" onClick={() => setConfirmOpen(false)} className="inline-flex h-8 w-8 min-h-0 items-center justify-center text-[#A1A1AA]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-sm text-[#A1A1AA]">
              Confirm you have the legal right to distribute this video. This record is stored with the publish action.
            </p>
            <label className="mt-4 flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={rights}
                onChange={(e) => setRights(e.target.checked)}
                className="mt-1 accent-[#FF7A00]"
              />
              I confirm distribution rights for this video.
            </label>
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setConfirmOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                disabled={!rights}
                onClick={() => {
                  setConfirmOpen(false);
                  setRights(true);
                  send("PUBLISHED", true);
                }}
              >
                Publish Video
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {testOpen && testSrc ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-2xl overflow-hidden rounded-2xl bg-[#1C1C20]">
            <div className="flex items-center justify-between px-4 py-3">
              <p className="text-sm font-medium">Test Preview · {formatDuration(previewStartSec)}–{formatDuration(previewEnd)}</p>
              <button type="button" onClick={() => setTestOpen(false)} className="inline-flex h-8 w-8 min-h-0 items-center justify-center text-[#A1A1AA]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <TestPreviewPlayer
              src={testSrc}
              startSec={previewStartSec}
              durationSec={previewDurationSec}
              useNativeRange={previewMode === "custom" && Boolean(previewFile || existing?.previewUrl)}
            />
          </div>
        </div>
      ) : null}
    </form>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 items-center justify-between gap-3 text-sm">
      <span>{label}</span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}

function TestPreviewPlayer({
  src,
  startSec,
  durationSec,
  useNativeRange,
}: {
  src: string;
  startSec: number;
  durationSec: number;
  useNativeRange: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const start = useNativeRange ? 0 : startSec;
    const end = useNativeRange ? durationSec : startSec + durationSec;
    const onReady = () => {
      video.currentTime = start;
      video.play().catch(() => {});
    };
    const onTime = () => {
      if (video.currentTime >= end) {
        video.pause();
        video.currentTime = end;
      }
    };
    video.addEventListener("loadedmetadata", onReady);
    video.addEventListener("timeupdate", onTime);
    return () => {
      video.removeEventListener("loadedmetadata", onReady);
      video.removeEventListener("timeupdate", onTime);
    };
  }, [src, startSec, durationSec, useNativeRange]);

  return <video ref={ref} src={src} controls playsInline className="aspect-video w-full bg-black" />;
}
