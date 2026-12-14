"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Copy,
  ExternalLink,
  ListVideo,
  Loader2,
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
  formatPreviewTimestamp,
} from "@/lib/utils";
import type { ImageMeta, VideoMeta } from "@/lib/media-meta";
import { toast } from "sonner";
import { uploadFileInChunks } from "@/lib/chunked-upload";
import { ModalPortal } from "@/components/ui/portal";
import { extractNonBlackThumbnail, extractThumbnailOptions } from "@/lib/extract-thumbnail";
import { defaultViralTitle, isDefaultViralTitle } from "@/lib/viral-title";

type Category = { id: string; name: string; active?: boolean };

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
  processingStage?: string | null;
  processingLog?: string | null;
  durationSec: number;
  thumbnailUrl: string | null;
  thumbnailCustom?: boolean;
  thumbnailOptions?: { id: string; atSec: number; url: string }[];
  selectedOptionId?: string | null;
  previewUrl: string | null;
  hasPreview?: boolean;
  hasOriginal?: boolean;
  originalUrl: string | null;
  originalName: string | null;
  originalSize: number | null;
  previewName: string | null;
  thumbnailName: string | null;
};

type ThumbOption = { id: string | null; atSec: number; url: string; local?: boolean };

type VideoPayload = {
  processingStatus?: string;
  processingLabel?: string;
  processingProgress?: number;
  processingError?: string | null;
  processingStage?: string | null;
  processingLog?: string | null;
  thumbnailUrl?: string | null;
  thumbnailCustom?: boolean;
  thumbnailOptions?: { id: string; atSec: number; url: string }[];
  selectedOptionId?: string | null;
  previewUrl?: string | null;
  hasPreview?: boolean;
  hasOriginal?: boolean;
};

type UploadResult = {
  id: string;
  publicId: number;
  url: string;
  title: string;
  pricePaise: number;
  previewDurationSec: number;
};

type DraftRecord = { id: string; publicId: number; title: string };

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

const draftPromiseByMount = { current: null as Promise<DraftRecord | null> | null };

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
  const abortRef = useRef<AbortController | null>(null);
  const chunkIdRef = useRef<string | null>(null);
  const consumedChunkRef = useRef<string | null>(null);
  const titleDirtyRef = useRef(Boolean(existing && !isDefaultViralTitle(existing.title, existing.publicId)));
  const skipPreviewDebounceRef = useRef(true);
  const thumbPersistedRef = useRef(Boolean(existing?.thumbnailUrl));
  const previewGenRef = useRef(0);
  const pendingSelectAtSecRef = useRef<number | null>(null);
  const selectedOptionIdRef = useRef<string | null>(existing?.selectedOptionId || null);
  const publicIdRef = useRef(existing?.publicId || nextPublicId);
  const host = useMemo(() => {
    try {
      return new URL(siteOrigin).host.replace(/^www\./, "");
    } catch {
      return "masalacorn.com";
    }
  }, [siteOrigin]);

  const [draftId, setDraftId] = useState<string | null>(existing?.id || null);
  const [reservedPublicId, setReservedPublicId] = useState<number | null>(existing?.publicId || null);
  const [title, setTitle] = useState(existing?.title || "");
  const [priceRupees, setPriceRupees] = useState(existing?.priceRupees ?? defaultPrice);
  const [description, setDescription] = useState(existing?.description || "");
  const [categoryId, setCategoryId] = useState(existing?.categoryId || "");
  const [previewStartSec, setPreviewStartSec] = useState(existing?.previewStartSec || 0);
  const [previewDurationSec, setPreviewDurationSec] = useState(
    existing?.previewDurationSec || defaultPreview,
  );
  const [allowDownload, setAllowDownload] = useState(existing?.allowDownload ?? true);
  const [showOnHomepage, setShowOnHomepage] = useState(existing?.showOnHomepage ?? true);
  const [showRelated, setShowRelated] = useState(existing?.showRelated ?? true);
  const [featured, setFeatured] = useState(existing?.featured ?? false);
  const [rights, setRights] = useState(Boolean(existing));
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [testOpen, setTestOpen] = useState(false);
  const [previewMode, setPreviewMode] = useState<"auto" | "custom">("auto");
  const [thumbMode, setThumbMode] = useState<"auto" | "custom">(existing?.thumbnailCustom ? "custom" : "auto");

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
  const [uploading, setUploading] = useState(false);
  const [upload, setUpload] = useState<{
    percent: number;
    loaded: number;
    total: number;
    speedBps: number;
    etaSec: number;
  } | null>(null);
  const [uploaded, setUploaded] = useState(Boolean(existing?.originalUrl || existing?.hasOriginal));
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UploadResult | null>(null);
  const [processing, setProcessing] = useState(existing?.processingStatus || "");
  const [processingLabel, setProcessingLabel] = useState(existing?.processingLabel || "");
  const [processingProgress, setProcessingProgress] = useState(existing?.processingProgress || 0);
  const [processingError, setProcessingError] = useState(existing?.processingError || null);
  const [processingStage, setProcessingStage] = useState(existing?.processingStage || "");
  const [processingLog, setProcessingLog] = useState(existing?.processingLog || "");
  const [logOpen, setLogOpen] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [thumbExistingUrl, setThumbExistingUrl] = useState(existing?.thumbnailUrl || null);
  const [thumbCustom, setThumbCustom] = useState(Boolean(existing?.thumbnailCustom));
  const [thumbGenerating, setThumbGenerating] = useState(false);
  const [generateMoreError, setGenerateMoreError] = useState<string | null>(null);
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, true>>({});
  const [thumbUploading, setThumbUploading] = useState(false);
  const [thumbUploadStatus, setThumbUploadStatus] = useState<string | null>(null);
  const [generatingMore, setGeneratingMore] = useState(false);
  const [thumbOptions, setThumbOptions] = useState<ThumbOption[]>(
    (existing?.thumbnailOptions || []).map((item) => ({ ...item })),
  );
  const [selectedOptionId, setSelectedOptionIdState] = useState<string | null>(existing?.selectedOptionId || null);
  function setSelectedOptionId(value: string | null) {
    selectedOptionIdRef.current = value;
    setSelectedOptionIdState(value);
  }
  const [previewServerUrl, setPreviewServerUrl] = useState(existing?.previewUrl || null);
  const [hasPreview, setHasPreview] = useState(Boolean(existing?.hasPreview || existing?.previewUrl));
  const [hasOriginal, setHasOriginal] = useState(Boolean(existing?.hasOriginal || existing?.originalUrl));

  const videoId = draftId || existing?.id || null;
  const publicId = reservedPublicId || existing?.publicId || nextPublicId;
  const durationSec = videoMeta?.durationSec || existing?.durationSec || 0;
  const previewEnd = previewStartSec + previewDurationSec;
  const originalReady = (uploaded && !uploading) || (!videoFile && hasOriginal);
  const thumbnailReady = Boolean(thumbExistingUrl || thumbUrl);
  const previewReady =
    previewMode === "custom"
      ? Boolean(previewFile || previewObjectUrl || previewServerUrl)
      : Boolean(previewServerUrl || hasPreview);
  const checksComplete =
    originalReady &&
    thumbnailReady &&
    previewReady &&
    (processing === "READY" || (previewMode === "custom" && processing !== "PROCESSING" && processing !== "PENDING"));
  const canPublish =
    Boolean(title.trim()) &&
    Boolean(videoId) &&
    checksComplete &&
    !busy &&
    !uploading &&
    !(durationSec > 0 && previewEnd > durationSec);

  useEffect(() => {
    if (mode !== "create" || existing?.id) return;
    if (!draftPromiseByMount.current) {
      draftPromiseByMount.current = fetch("/api/admin/videos/draft", { method: "POST" })
        .then(async (res) => {
          const data = (await res.json()) as DraftRecord & { error?: string };
          if (!res.ok || !data.id) throw new Error(data.error || "Could not reserve a video ID.");
          return { id: data.id, publicId: data.publicId, title: data.title };
        })
        .catch((err) => {
          draftPromiseByMount.current = null;
          toast.error(err instanceof Error ? err.message : "Could not reserve a video ID.");
          return null;
        });
    }
    let cancelled = false;
    draftPromiseByMount.current.then((data) => {
      if (cancelled || !data) return;
      setDraftId(data.id);
      setReservedPublicId(data.publicId);
      publicIdRef.current = data.publicId;
      if (!titleDirtyRef.current) setTitle(data.title || defaultViralTitle(data.publicId));
    });
    return () => {
      cancelled = true;
    };
  }, [mode, existing?.id]);

  useEffect(() => {
    const id = videoId;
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
      if (data.video.processingStage != null) setProcessingStage(data.video.processingStage);
      if (data.video.processingLog != null) setProcessingLog(data.video.processingLog);
      applyVideoPayload(data.video);
      if (typeof data.video.hasPreview === "boolean") setHasPreview(data.video.hasPreview);
      if (typeof data.video.hasOriginal === "boolean") setHasOriginal(data.video.hasOriginal);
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
  }, [videoId, processing]);

  useEffect(() => {
    if (processing === "READY") {
      setThumbGenerating(false);
      setRetrying(false);
    } else if (processing === "FAILED") {
      setThumbGenerating(false);
      setRetrying(false);
    } else if (
      (processing === "PROCESSING" || processing === "PENDING") &&
      thumbMode === "auto" &&
      !thumbCustom &&
      thumbOptions.length === 0
    ) {
      setThumbGenerating(true);
    }
  }, [processing, thumbMode, thumbCustom, thumbOptions.length]);

  useEffect(() => {
    if (skipPreviewDebounceRef.current) {
      skipPreviewDebounceRef.current = false;
      return;
    }
    if (!videoId || !hasOriginal || previewMode !== "auto") return;
    const handle = window.setTimeout(() => {
      void requestPreview(videoId);
      if (thumbMode === "auto" && videoFile) void generateLocalThumbnail(videoFile);
    }, 900);
    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewStartSec, previewDurationSec, previewMode, videoId, hasOriginal]);

  function markTitleDirty(value: string) {
    const dirty = Boolean(value.trim()) && !isDefaultViralTitle(value, publicId);
    titleDirtyRef.current = dirty;
    setTitle(value);
  }

  async function ensureDraft() {
    if (draftId) return draftId;
    if (existing?.id) return existing.id;
    if (!draftPromiseByMount.current) {
      draftPromiseByMount.current = fetch("/api/admin/videos/draft", { method: "POST" }).then(async (res) => {
        const data = (await res.json()) as DraftRecord & { error?: string };
        if (!res.ok || !data.id) throw new Error(data.error || "Could not reserve a video ID.");
        return { id: data.id, publicId: data.publicId, title: data.title };
      });
    }
    const data = await draftPromiseByMount.current;
    if (!data) throw new Error("Could not reserve a video ID.");
    setDraftId(data.id);
    setReservedPublicId(data.publicId);
    publicIdRef.current = data.publicId;
    if (!titleDirtyRef.current) setTitle(data.title || defaultViralTitle(data.publicId));
    return data.id;
  }

  function buildFormData(status: "DRAFT" | "PUBLISHED") {
    const data = new FormData();
    data.set("title", title.trim() || defaultViralTitle(publicIdRef.current || publicId));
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
    data.set("rightsConfirmed", rights || status === "DRAFT" ? "true" : "false");
    data.set("generatePreview", previewMode === "auto" ? "true" : "false");
    data.set("thumbnailMode", thumbMode);
    data.set("generateThumbnail", thumbMode === "auto" && !thumbFile ? "true" : "false");
    if (videoMeta?.durationSec) data.set("durationSec", String(Math.round(videoMeta.durationSec)));
    if (videoMeta?.width) data.set("width", String(videoMeta.width));
    if (videoMeta?.height) data.set("height", String(videoMeta.height));
    if (thumbMode === "custom" && thumbFile && !thumbPersistedRef.current) data.set("thumbnail", thumbFile);
    if (previewMode === "custom" && previewFile) data.set("previewFile", previewFile);
    return data;
  }

  async function persistMedia(
    id: string,
    extra?: FormData,
    options?: { status?: "DRAFT" | "PUBLISHED" },
  ) {
    const data = extra || buildFormData(options?.status || "DRAFT");
    if (options?.status) data.set("status", options.status);
    else data.delete("status");
    const res = await fetch(`/api/admin/videos/${id}`, { method: "PATCH", body: data });
    const json = (await res.json().catch(() => ({}))) as {
      error?: string;
      video?: VideoPayload;
    };
    if (!res.ok) throw new Error(json.error || "Could not save video.");
    if (json.video) applyVideoPayload(json.video);
    return json.video;
  }

  function applyVideoPayload(video: VideoPayload) {
    if (video.processingStatus) setProcessing(video.processingStatus);
    if (video.processingLabel) setProcessingLabel(video.processingLabel);
    if (typeof video.processingProgress === "number") setProcessingProgress(video.processingProgress);
    if (video.processingError !== undefined) setProcessingError(video.processingError || null);
    if (video.processingStage !== undefined) setProcessingStage(video.processingStage || "");
    if (video.processingLog !== undefined) setProcessingLog(video.processingLog || "");
    if (video.thumbnailUrl) setThumbExistingUrl(video.thumbnailUrl);
    if (typeof video.thumbnailCustom === "boolean") setThumbCustom(video.thumbnailCustom);
    if (video.previewUrl) setPreviewServerUrl(video.previewUrl);
    if (typeof video.hasPreview === "boolean") setHasPreview(video.hasPreview);
    if (typeof video.hasOriginal === "boolean") setHasOriginal(video.hasOriginal);
    if (video.thumbnailOptions) {
      setThumbOptions((current) => {
        if (!video.thumbnailOptions?.length && current.some((item) => item.local)) return current;
        current.filter((item) => item.local).forEach((item) => URL.revokeObjectURL(item.url));
        return video.thumbnailOptions || [];
      });
      if (video.thumbnailOptions.length) setThumbGenerating(false);
      const pending = pendingSelectAtSecRef.current;
      const currentSelected = selectedOptionIdRef.current;
      const keepManual = Boolean(currentSelected && !String(currentSelected).startsWith("local-"));
      if (pending != null && video.thumbnailOptions.length && !keepManual) {
        const closest = video.thumbnailOptions.reduce((best, item) =>
          Math.abs(item.atSec - pending) < Math.abs(best.atSec - pending) ? item : best,
        );
        pendingSelectAtSecRef.current = null;
        setSelectedOptionId(closest.id);
        if (closest.url) setThumbExistingUrl(closest.url);
        if (closest.id) {
          void fetch(`/api/admin/videos/${videoId}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ action: "select-thumbnail", assetId: closest.id }),
          });
        }
      } else if (video.selectedOptionId && !keepManual) {
        setSelectedOptionId(video.selectedOptionId);
      }
    } else if (video.selectedOptionId && !(selectedOptionIdRef.current && !String(selectedOptionIdRef.current).startsWith("local-"))) {
      setSelectedOptionId(video.selectedOptionId);
    }
  }

  async function persistThumbnail(file: File, mode: "auto" | "custom") {
    const id = await ensureDraft();
    const data = buildFormData("DRAFT");
    data.set("thumbnailMode", mode);
    data.set("generateThumbnail", "false");
    data.set("thumbnail", file);
    if (mode === "custom") {
      data.set("action", "replace-thumbnail");
    }
    setThumbUploading(true);
    setThumbUploadStatus("Uploading…");
    try {
      await persistMedia(id, data);
      thumbPersistedRef.current = true;
      setThumbUploadStatus("Saved");
    } finally {
      setThumbUploading(false);
    }
  }

  async function selectThumbOption(assetId: string, atSec: number, url: string) {
    if (!videoId) {
      pendingSelectAtSecRef.current = atSec;
      setSelectedOptionId(assetId);
      setThumbExistingUrl(url);
      return;
    }
    setSelectedOptionId(assetId);
    setThumbExistingUrl(url);
    setThumbMode("auto");
    setThumbCustom(false);
    const res = await fetch(`/api/admin/videos/${videoId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "select-thumbnail", assetId }),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string; video?: VideoPayload };
    if (!res.ok) {
      toast.error(json.error || "Could not select thumbnail.");
      return;
    }
    if (json.video) applyVideoPayload(json.video);
  }

  async function generateMoreThumbs() {
    if (!videoId) {
      setGenerateMoreError("Save the draft before generating more thumbnails.");
      return;
    }
    if (!hasOriginal) {
      setGenerateMoreError("Upload the original video before generating more thumbnails.");
      return;
    }
    if (generatingMore) return;
    setGeneratingMore(true);
    setGenerateMoreError(null);
    try {
      const res = await fetch(`/api/admin/videos/${videoId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "generate-more-thumbnails", count: 4 }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string; video?: VideoPayload };
      if (!res.ok) throw new Error(json.error || "Could not generate more thumbnails.");
      if (json.video) applyVideoPayload(json.video);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not generate more thumbnails.";
      setGenerateMoreError(message);
      toast.error(message);
    } finally {
      setGeneratingMore(false);
    }
  }

  async function removeCustomThumbnail() {
    if (thumbUrl) URL.revokeObjectURL(thumbUrl);
    setThumbFile(null);
    setThumbMeta(null);
    setThumbUrl(null);
    setThumbMode("auto");
    setThumbCustom(false);
    setThumbUploadStatus(null);
    if (videoId) {
      const res = await fetch(`/api/admin/videos/${videoId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "remove-custom-thumbnail" }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string; video?: VideoPayload };
      if (res.ok && json.video) applyVideoPayload(json.video);
    }
    if (videoFile && thumbOptions.length === 0) void generateLocalThumbnail(videoFile);
  }

  async function requestPreview(id: string) {
    const token = ++previewGenRef.current;
    const res = await fetch(`/api/admin/videos/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "process-preview",
        previewStartSec,
        previewDurationSec,
        generateThumbnail: thumbMode === "auto",
      }),
    });
    if (token !== previewGenRef.current) return;
    if (!res.ok) return;
    setProcessing("PROCESSING");
    setProcessingLabel("Processing");
  }

  async function startImmediateUpload(file: File) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    chunkIdRef.current = null;
    consumedChunkRef.current = null;
    setUploading(true);
    setUploaded(false);
    setHasOriginal(false);
    setHasPreview(false);
    setPreviewServerUrl(null);
    setError(null);
    setUpload({ percent: 0, loaded: 0, total: file.size, speedBps: 0, etaSec: 0 });
    skipPreviewDebounceRef.current = true;
    try {
      const id = await ensureDraft();
      const chunkId = await uploadFileInChunks(file, (state) => setUpload(state), controller.signal, null);
      if (controller.signal.aborted) return;
      chunkIdRef.current = chunkId;
      const data = buildFormData("DRAFT");
      data.set("chunkUploadId", chunkId);
      if (thumbMode === "auto") data.delete("thumbnail");
      await persistMedia(id, data);
      consumedChunkRef.current = chunkId;
      setUploaded(true);
      setHasOriginal(true);
      setProcessing("PROCESSING");
      setProcessingLabel("Processing");
      toast.success("Video uploaded. Generating preview…");
    } catch (err) {
      if ((err as DOMException).name === "AbortError") {
        setError("Upload cancelled.");
        return;
      }
      const message = err instanceof Error ? err.message : "Upload failed";
      setError(message);
      toast.error(message);
    } finally {
      setUploading(false);
    }
  }

  async function generateLocalThumbnail(file: File, meta?: VideoMeta | null) {
    const pixels = (meta?.width || 0) * (meta?.height || 0);
    const tooHeavy = file.size > 8 * 1024 * 1024 || pixels > 1_200_000;
    if (tooHeavy) {
      setThumbGenerating(true);
      return;
    }
    setThumbGenerating(true);
    try {
      const extracted = await extractThumbnailOptions(file, previewStartSec, previewDurationSec, 6);
      setThumbOptions((current) => {
        current.filter((item) => item.local).forEach((item) => URL.revokeObjectURL(item.url));
        return extracted.map((item, index) => ({
          id: `local-${index}`,
          atSec: item.atSec,
          url: item.objectUrl,
          local: true,
        }));
      });
      const preferredIndex = Math.min(1, extracted.length - 1);
      const preferred = extracted[preferredIndex] || extracted[0];
      if (preferred) {
        pendingSelectAtSecRef.current = preferred.atSec;
        setSelectedOptionId(`local-${preferredIndex}`);
        setThumbExistingUrl(preferred.objectUrl);
        setThumbUrl(preferred.objectUrl);
        thumbPersistedRef.current = false;
      }
    } catch (err) {
      try {
        const extracted = await extractNonBlackThumbnail(file, previewStartSec, previewDurationSec);
        setThumbExistingUrl(extracted.objectUrl);
        setThumbUrl(extracted.objectUrl);
      } catch {
        toast.error(err instanceof Error ? err.message : "Could not generate thumbnail.");
      }
    } finally {
      setThumbGenerating(false);
    }
  }

  function assignVideo(file: File | null, meta: VideoMeta | null, url: string | null) {
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    abortRef.current?.abort();
    chunkIdRef.current = null;
    consumedChunkRef.current = null;
    setVideoFile(file);
    setVideoMeta(meta);
    setVideoUrl(url);
    setUploaded(false);
    setError(null);
    setUpload(null);
    setThumbOptions((current) => {
      current.filter((item) => item.local).forEach((item) => URL.revokeObjectURL(item.url));
      return [];
    });
    if (!file) {
      setUploading(false);
      return;
    }
    if (thumbMode === "auto") void generateLocalThumbnail(file, meta);
    void startImmediateUpload(file);
  }

  function assignThumb(file: File | null, meta: ImageMeta | null, url: string | null) {
    if (thumbUrl) URL.revokeObjectURL(thumbUrl);
    setThumbFile(file);
    setThumbMeta(meta);
    setThumbUrl(url);
    thumbPersistedRef.current = false;
    if (file) {
      setThumbMode("custom");
      setThumbCustom(true);
      setThumbExistingUrl(url);
      void persistThumbnail(file, "custom").catch((err) => {
        toast.error(err instanceof Error ? err.message : "Could not save thumbnail.");
        setThumbUploadStatus("Failed");
      });
      return;
    }
    void removeCustomThumbnail();
  }

  function assignPreview(file: File | null, meta: VideoMeta | null, url: string | null) {
    if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
    setPreviewFile(file);
    setPreviewMeta(meta);
    setPreviewObjectUrl(url);
    if (file && videoId) {
      const data = buildFormData("DRAFT");
      data.set("previewFile", file);
      data.set("generatePreview", "false");
      void persistMedia(videoId, data).catch((err) => {
        toast.error(err instanceof Error ? err.message : "Could not save preview.");
      });
    }
  }

  function validate(status: "DRAFT" | "PUBLISHED", rightsOk = false) {
    if (!title.trim()) {
      toast.error("Enter a video title.");
      return false;
    }
    if (!videoId) {
      toast.error("Reserving a numeric URL ID… try again in a moment.");
      return false;
    }
    if (!originalReady) {
      toast.error(uploading ? "Wait for the video upload to finish." : "Select a video file.");
      return false;
    }
    if (durationSec > 0 && previewEnd > durationSec) {
      toast.error("Preview range exceeds the original video duration.");
      return false;
    }
    if (previewMode === "custom" && !previewFile && !previewServerUrl) {
      toast.error("Upload a custom preview or switch to auto-generate.");
      return false;
    }
    if (thumbMode === "custom" && !thumbFile && !thumbCustom && !thumbExistingUrl) {
      toast.error("Upload a custom thumbnail or switch to auto-generate.");
      return false;
    }
    if (status === "PUBLISHED" && !checksComplete) {
      toast.error("Wait until the video, preview and thumbnail are ready.");
      return false;
    }
    if (status === "PUBLISHED" && !rights && !rightsOk) {
      setConfirmOpen(true);
      return false;
    }
    return true;
  }

  async function save(status: "DRAFT" | "PUBLISHED", rightsOk = false) {
    if (!validate(status, rightsOk)) return;
    const id = await ensureDraft();
    setBusy(true);
    setError(null);
    try {
      if (status === "PUBLISHED") {
        const res = await fetch(`/api/admin/videos/${id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            title: title.trim(),
            description,
            priceRupees,
            previewStartSec,
            previewDurationSec,
            categoryId: categoryId || null,
            allowDownload,
            showOnHomepage,
            showRelated,
            featured,
            status: "PUBLISHED",
            rightsConfirmed: true,
          }),
        });
        const json = (await res.json().catch(() => ({}))) as { error?: string; video?: { publicId?: number } };
        if (!res.ok) throw new Error(json.error || "Could not publish.");
        setResult({
          id,
          publicId,
          url: `/${publicId}`,
          title: title.trim(),
          pricePaise: Math.round(priceRupees * 100),
          previewDurationSec,
        });
        toast.success(`Published /${publicId}`);
        return;
      }
      const data = buildFormData("DRAFT");
      if (previewMode === "custom" && previewFile) data.set("previewFile", previewFile);
      await persistMedia(id, data, { status: "DRAFT" });
      toast.success("Draft saved. Numeric short link is unchanged.");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not save.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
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
              <div>Publishing: PUBLISHED</div>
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
          <Button type="button" onClick={() => window.open(absolute, "_blank", "noopener,noreferrer")}>
            <ExternalLink /> Open Video
          </Button>
          <Button variant="outline" onClick={() => router.push(`/admin/videos/${result.id}`)}>
            <Pencil /> Edit Video
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              draftPromiseByMount.current = null;
              window.location.reload();
            }}
          >
            <Plus /> Upload Another Video
          </Button>
          <Button variant="outline" onClick={() => router.push("/admin/videos")}>
            <ListVideo /> All Videos
          </Button>
        </div>
      </div>
    );
  }

  const testSrc = previewObjectUrl || previewServerUrl || videoUrl || existing?.previewUrl || existing?.originalUrl || null;
  const dropzoneKind = uploading
    ? "uploading"
    : processing === "FAILED"
      ? "failed"
      : retrying
        ? "retrying"
        : processing === "PROCESSING" || processing === "PENDING"
          ? "processing"
          : processing === "READY"
            ? "ready"
            : "idle";
  const statusHint = uploading
    ? `Uploading ${upload?.percent ?? 0}%`
    : processing === "PROCESSING" || processing === "PENDING"
      ? `${processingLabel || "Processing"} ${processingProgress ? `${processingProgress}%` : ""}`.trim()
      : processing === "FAILED"
        ? processingLabel || (processingStage === "preview" ? "Preview failed" : "Processing failed")
        : processing === "READY"
          ? "Ready to publish"
          : uploaded
            ? "Uploaded"
            : "Waiting for video";
  const visibleThumbs = thumbOptions.filter((option) => option.url && !brokenThumbs[option.url]);
  const generateMoreBlockedReason = !hasOriginal
    ? "Upload the original video first"
    : !videoId
      ? "Saving draft…"
      : generatingMore
        ? "Generating additional frames…"
        : null;

  return (
    <form
      className="space-y-4 pb-24"
      onSubmit={(e) => {
        e.preventDefault();
        void save("PUBLISHED");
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
          existingUrl={videoFile ? null : existing?.originalUrl}
          existingName={existing?.originalName}
          existingSize={existing?.originalSize}
          existingDuration={existing?.durationSec}
          onSelect={assignVideo}
          uploading={uploading}
          upload={upload}
          uploaded={uploaded && !uploading}
          error={error}
          statusText={statusHint}
          statusKind={dropzoneKind}
          onRetry={() => {
            if (videoFile) void startImmediateUpload(videoFile);
          }}
          onCancel={() => {
            abortRef.current?.abort();
            setUploading(false);
            setError("Upload cancelled.");
          }}
        />

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-medium text-[#A1A1AA]">Thumbnail</p>
            <div className="mb-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  if (thumbCustom || thumbFile) {
                    void removeCustomThumbnail();
                    return;
                  }
                  setThumbMode("auto");
                  if (videoFile && thumbOptions.length === 0) void generateLocalThumbnail(videoFile);
                }}
                className={`h-9 min-h-0 rounded-lg border text-xs ${thumbMode === "auto" ? "border-[#FF7A00] text-white" : "border-[#2C2C30] text-[#A1A1AA]"}`}
              >
                Auto-generate
              </button>
              <button
                type="button"
                onClick={() => setThumbMode("custom")}
                className={`h-9 min-h-0 rounded-lg border text-xs ${thumbMode === "custom" ? "border-[#FF7A00] text-white" : "border-[#2C2C30] text-[#A1A1AA]"}`}
              >
                Upload Custom
              </button>
            </div>
            {thumbMode === "auto" ? (
              visibleThumbs.length || thumbGenerating || thumbExistingUrl ? (
                <div className="overflow-hidden rounded-xl border border-[#2C2C30] bg-[#0c0c0e] p-2">
                  <div className="grid grid-cols-3 gap-2">
                    {(visibleThumbs.length
                      ? visibleThumbs
                      : thumbExistingUrl
                        ? [{ id: selectedOptionId, atSec: 0, url: thumbExistingUrl, local: true }]
                        : []
                    ).map((option) => {
                        const selected = option.id
                          ? option.id === selectedOptionId
                          : option.url === thumbExistingUrl;
                        return (
                          <button
                            key={option.id || option.url}
                            type="button"
                            onClick={() => {
                              if (option.local || !option.id) {
                                pendingSelectAtSecRef.current = option.atSec;
                                setSelectedOptionId(option.id);
                                setThumbExistingUrl(option.url);
                                return;
                              }
                              void selectThumbOption(option.id, option.atSec, option.url);
                            }}
                            className={`relative overflow-hidden rounded-lg border-2 ${
                              selected ? "border-[#FF7A00]" : "border-[#2C2C30]"
                            }`}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={option.url}
                              alt=""
                              className="aspect-video w-full object-cover"
                              onError={() => {
                                if (option.url) setBrokenThumbs((current) => ({ ...current, [option.url]: true }));
                              }}
                            />
                            {selected ? (
                              <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#FF7A00] text-white">
                                <Check className="h-3 w-3" strokeWidth={3} />
                              </span>
                            ) : null}
                            <span className="block bg-black/55 px-1 py-0.5 text-center text-[10px] text-[#E4E4E7]">
                              {formatPreviewTimestamp(option.atSec)}
                            </span>
                          </button>
                        );
                      })}
                    {thumbGenerating && visibleThumbs.length < 6
                      ? Array.from({ length: Math.max(0, 6 - Math.max(visibleThumbs.length, 1)) }).map((_, index) => (
                          <div
                            key={`skel-${index}`}
                            className="flex aspect-video items-center justify-center rounded-lg border border-dashed border-[#2C2C30] bg-[#09090B]"
                          >
                            <Loader2 className="h-4 w-4 animate-spin text-[#FF7A00]" />
                          </div>
                        ))
                      : null}
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2 px-1">
                    <p className="text-[11px] text-[#A1A1AA]">
                      {thumbGenerating
                        ? "Generating thumbnails…"
                        : generatingMore
                          ? "Generating more frames…"
                          : "Select a frame from the preview"}
                    </p>
                    <button
                      type="button"
                      disabled={Boolean(generateMoreBlockedReason)}
                      title={generateMoreBlockedReason || "Generate additional thumbnail frames"}
                      onClick={() => void generateMoreThumbs()}
                      className="h-7 min-h-0 rounded-md border border-[#2C2C30] px-2 text-[11px] text-white disabled:opacity-50"
                    >
                      {generatingMore ? "Generating…" : "Generate More"}
                    </button>
                  </div>
                  {generateMoreBlockedReason && !generatingMore && !hasOriginal ? (
                    <p className="mt-1 px-1 text-[11px] text-[#A1A1AA]">{generateMoreBlockedReason}</p>
                  ) : null}
                  {generateMoreError ? (
                    <div className="mt-2 flex items-center justify-between gap-2 px-1">
                      <p className="text-[11px] text-red-400">{generateMoreError}</p>
                      <button
                        type="button"
                        onClick={() => void generateMoreThumbs()}
                        className="h-7 min-h-0 rounded-md border border-red-500/40 px-2 text-[11px] text-red-300"
                      >
                        Retry
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="flex min-h-[140px] flex-col items-center justify-center rounded-xl border border-dashed border-[#2C2C30] bg-[#0c0c0e] px-3 text-center">
                  <span className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-[#FF7A00]/12 text-[#FF7A00]">
                    {processing === "PROCESSING" || uploading ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : (
                      <WandSparkles className="h-5 w-5" />
                    )}
                  </span>
                  <p className="text-sm font-medium text-white">Auto-generate</p>
                  <p className="mt-1 text-xs text-[#A1A1AA]">Six frames are taken from the preview</p>
                </div>
              )
            ) : (
              <ImageDropzone
                file={thumbFile}
                meta={thumbMeta}
                objectUrl={thumbUrl}
                existingUrl={thumbFile ? null : thumbCustom ? thumbExistingUrl : null}
                existingName={existing?.thumbnailName}
                maxBytes={maxImageBytes}
                uploading={thumbUploading}
                status={thumbUploadStatus}
                onSelect={assignThumb}
              />
            )}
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
              previewServerUrl ? (
                <div className="overflow-hidden rounded-xl border border-[#2C2C30] bg-[#0c0c0e]">
                  <video
                    src={previewServerUrl}
                    className="aspect-video w-full bg-black object-contain"
                    controls
                    playsInline
                    preload="metadata"
                    controlsList="nodownload noplaybackrate"
                  />
                  <p className="px-3 py-2 text-xs text-[#A1A1AA]">Generated preview · {previewDurationSec}s</p>
                </div>
              ) : (
                <div className="flex min-h-[140px] flex-col items-center justify-center rounded-xl border border-dashed border-[#2C2C30] bg-[#0c0c0e] px-3 text-center">
                  <span className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-[#FF7A00]/12 text-[#FF7A00]">
                    {processing === "PROCESSING" || uploading ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : (
                      <WandSparkles className="h-5 w-5" />
                    )}
                  </span>
                  <p className="text-sm font-medium text-white">
                    {uploading
                      ? "Waiting for upload…"
                      : processing === "PROCESSING" || processing === "PENDING"
                        ? "Generating preview…"
                        : "Auto-generate"}
                  </p>
                  <p className="mt-1 text-xs text-[#A1A1AA]">From original video</p>
                </div>
              )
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

      <Section title="Video Information">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="title">Video title</Label>
            <Input
              id="title"
              value={title}
              onChange={(e) => markTitleDirty(e.target.value)}
              placeholder={defaultViralTitle(publicId)}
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
        <div className="mt-0 flex items-center justify-between rounded-lg bg-[#0c0c0e] px-3 py-2.5">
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
        <p className="mt-2 text-xs text-[#A1A1AA]">
          {mode === "edit"
            ? `The numeric public URL stays ${existing?.publicId}.`
            : "This numeric ID is reserved for this draft and will not change on publish."}
        </p>
        <div className="mt-4 space-y-3">
          <ToggleRow label="Allow downloading" checked={allowDownload} onChange={setAllowDownload} />
          <ToggleRow label="Show on homepage" checked={showOnHomepage} onChange={setShowOnHomepage} />
          <ToggleRow label="Show related videos" checked={showRelated} onChange={setShowRelated} />
          <ToggleRow label="Featured" checked={featured} onChange={setFeatured} />
        </div>
        <p className="mt-3 text-xs text-[#A1A1AA]">Status: {statusHint}</p>
        {processingError ? <p className="mt-2 text-sm text-red-400">{processingError}</p> : null}
        {processingLog ? (
          <details
            className="mt-2 rounded-lg border border-[#2C2C30] bg-[#0c0c0e] p-2"
            open={logOpen}
            onToggle={(event) => setLogOpen((event.target as HTMLDetailsElement).open)}
          >
            <summary className="cursor-pointer text-xs text-[#A1A1AA]">Technical log</summary>
            <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all text-[10px] text-[#E4E4E7]">
              {processingLog}
            </pre>
          </details>
        ) : null}
        {processing === "FAILED" && videoId ? (
          <Button
            type="button"
            className="mt-3"
            onClick={async () => {
              setRetrying(true);
              const res = await fetch(`/api/admin/videos/${videoId}`, {
                method: "PATCH",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ action: "retry-processing" }),
              });
              if (!res.ok) {
                setRetrying(false);
                toast.error("Retry failed");
              } else {
                setProcessing("PROCESSING");
                setProcessingLabel("Retrying");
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
            disabled={busy || uploading || !videoId}
            onClick={() => void save("DRAFT")}
          >
            Save Draft
          </Button>
          <Button type="submit" className="min-h-12 flex-1" disabled={!canPublish}>
            {busy ? "Publishing…" : mode === "edit" && existing?.status === "PUBLISHED" ? "Save Changes" : "Publish Video"}
          </Button>
        </div>
      </div>

      <ModalPortal open={confirmOpen} onClose={() => setConfirmOpen(false)} className="max-w-md">
        <div className="w-full rounded-2xl bg-[#1C1C20] p-5">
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
                void save("PUBLISHED", true);
              }}
            >
              Publish Video
            </Button>
          </div>
        </div>
      </ModalPortal>

      <ModalPortal open={Boolean(testOpen && testSrc)} onClose={() => setTestOpen(false)} className="max-w-2xl">
        <div className="w-full overflow-hidden rounded-2xl bg-[#1C1C20]">
          <div className="flex items-center justify-between px-4 py-3">
            <p className="text-sm font-medium">
              Test Preview · {formatDuration(previewStartSec)}–{formatDuration(previewEnd)}
            </p>
            <button type="button" onClick={() => setTestOpen(false)} className="inline-flex h-8 w-8 min-h-0 items-center justify-center text-[#A1A1AA]">
              <X className="h-4 w-4" />
            </button>
          </div>
          {testSrc ? (
            <TestPreviewPlayer
              src={testSrc}
              startSec={previewStartSec}
              durationSec={previewDurationSec}
              useNativeRange={Boolean(previewServerUrl || (previewMode === "custom" && (previewFile || existing?.previewUrl)))}
            />
          ) : null}
        </div>
      </ModalPortal>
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

  return (
    <video
      ref={ref}
      src={src}
      controls
      playsInline
      className="aspect-video w-full bg-black"
    />
  );
}
