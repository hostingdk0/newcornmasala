"use client";

import { useEffect, useRef, useState } from "react";
import {
  CircleCheck,
  Film,
  Pause,
  Play,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { formatBytes, formatDuration, formatEta, formatResolution, formatSpeed } from "@/lib/utils";
import { fileExt, readVideoMeta, type VideoMeta } from "@/lib/media-meta";
import { toast } from "sonner";

export type VideoSelection = {
  file: File | null;
  meta: VideoMeta | null;
  objectUrl: string | null;
};

type UploadState = {
  percent: number;
  loaded: number;
  total: number;
  speedBps: number;
  etaSec: number;
};

type Props = {
  variant?: "hero" | "compact";
  label: string;
  hint: string;
  accept?: string;
  maxBytes: number;
  file: File | null;
  meta: VideoMeta | null;
  objectUrl: string | null;
  existingUrl?: string | null;
  existingName?: string | null;
  existingSize?: number | null;
  existingDuration?: number | null;
  onSelect: (file: File | null, meta: VideoMeta | null, objectUrl: string | null) => void;
  uploading?: boolean;
  upload?: UploadState | null;
  uploaded?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onCancel?: () => void;
};

const ACCEPT = "video/*,video/mp4,video/webm,video/quicktime";

export function VideoDropzone({
  variant = "hero",
  label,
  hint,
  accept = ACCEPT,
  maxBytes,
  file,
  meta,
  objectUrl,
  existingUrl,
  existingName,
  existingSize,
  existingDuration,
  onSelect,
  uploading,
  upload,
  uploaded,
  error,
  onRetry,
  onCancel,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [drag, setDrag] = useState(false);
  const [playing, setPlaying] = useState(false);
  const previewSrc = objectUrl || existingUrl || null;
  const hasMedia = Boolean(file || existingUrl);

  useEffect(() => {
    return () => {
      setPlaying(false);
    };
  }, [previewSrc]);

  async function applyFile(next: File | null) {
    if (!next) {
      onSelect(null, null, null);
      return;
    }
    if (next.size > maxBytes) {
      onSelect(null, null, null);
      throw new Error(`File exceeds the ${formatBytes(maxBytes)} limit.`);
    }
    const nextMeta = await readVideoMeta(next).catch(() => ({ durationSec: 0, width: 0, height: 0 }));
    onSelect(next, nextMeta, URL.createObjectURL(next));
  }

  async function fromList(list: FileList | null) {
    const next = list?.[0] || null;
    try {
      await applyFile(next);
    } catch (err) {
      onSelect(null, null, null);
      toast.error(err instanceof Error ? err.message : "Could not use that video file.");
    }
  }

  function togglePlay() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  }

  const name = file?.name || existingName || "video.mp4";
  const size = file?.size ?? existingSize ?? 0;
  const duration = meta?.durationSec || existingDuration || 0;
  const resolution = meta ? formatResolution(meta.width, meta.height) : "";

  if (hasMedia) {
    return (
      <div className="rounded-xl border border-[#2C2C30] bg-[#0c0c0e] p-3">
        <div className="flex gap-3">
          <div className="relative h-16 w-28 shrink-0 overflow-hidden rounded-lg bg-[#1C1C20]">
            {previewSrc ? (
              <video
                ref={videoRef}
                src={previewSrc}
                className="h-full w-full object-cover"
                muted
                playsInline
                preload="metadata"
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onEnded={() => setPlaying(false)}
              />
            ) : (
              <div className="flex h-full items-center justify-center">
                <Film className="h-5 w-5 text-[#FF7A00]" />
              </div>
            )}
            <button
              type="button"
              aria-label={playing ? "Pause" : "Play"}
              onClick={togglePlay}
              className="absolute inset-0 flex items-center justify-center bg-black/30"
            >
              <span className="flex h-7 w-7 min-h-0 items-center justify-center rounded-full bg-[#FF7A00]">
                {playing ? (
                  <Pause className="h-3 w-3 fill-white text-white" />
                ) : (
                  <Play className="ml-0.5 h-3 w-3 fill-white text-white" />
                )}
              </span>
            </button>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-white">{name}</p>
                <p className="mt-0.5 truncate text-xs text-[#A1A1AA]">
                  {[
                    size ? formatBytes(size) : null,
                    duration ? formatDuration(duration) : null,
                    resolution,
                    fileExt(name),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="h-8 min-h-0 px-2 text-xs font-medium text-[#FF7A00]"
                >
                  Replace
                </button>
                <button
                  type="button"
                  aria-label="Remove video"
                  onClick={() => onSelect(null, null, null)}
                  className="inline-flex h-8 w-8 min-h-0 items-center justify-center text-[#A1A1AA]"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
            {uploading && upload ? (
              <div className="mt-2">
                <div className="flex items-center justify-between text-[11px] text-[#A1A1AA]">
                  <span>{upload.percent}%</span>
                  <span>
                    {formatBytes(upload.loaded)} / {formatBytes(upload.total)}
                    {upload.speedBps ? ` · ${formatSpeed(upload.speedBps)}` : ""}
                    {upload.etaSec ? ` · ${formatEta(upload.etaSec)}` : ""}
                  </span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-[#2C2C30]">
                  <div className="h-full bg-[#FF7A00]" style={{ width: `${upload.percent}%` }} />
                </div>
                {onCancel ? (
                  <button type="button" onClick={onCancel} className="mt-1 h-7 min-h-0 text-xs text-[#A1A1AA]">
                    Cancel Upload
                  </button>
                ) : null}
              </div>
            ) : uploaded ? (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-emerald-400">
                <CircleCheck className="h-3.5 w-3.5" />
                Video uploaded successfully
              </p>
            ) : file ? (
              <p className="mt-2 text-xs text-[#A1A1AA]">Selected locally · not uploaded yet</p>
            ) : (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-emerald-400">
                <CircleCheck className="h-3.5 w-3.5" />
                Existing file on server
              </p>
            )}
            {error ? (
              <div className="mt-2 flex items-center justify-between gap-2">
                <p className="text-xs text-red-400">{error}</p>
                {onRetry ? (
                  <button
                    type="button"
                    onClick={onRetry}
                    className="inline-flex h-8 min-h-0 items-center gap-1 text-xs text-[#FF7A00]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry Upload
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="hidden"
          onChange={(e) => {
            fromList(e.target.files).catch(() => {});
            e.target.value = "";
          }}
        />
      </div>
    );
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        fromList(e.dataTransfer.files).catch(() => {});
      }}
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-dashed px-4 text-center transition-colors",
        variant === "hero" ? "min-h-[180px] py-8" : "min-h-[140px] py-6",
        drag ? "border-[#FF7A00] bg-[#FF7A00]/8" : "border-[#2C2C30] bg-[#0c0c0e] hover:border-[#FF7A00]/70",
      )}
    >
      <span
        className={cn(
          "mb-3 flex items-center justify-center rounded-full bg-[#FF7A00]/12 text-[#FF7A00]",
          variant === "hero" ? "h-12 w-12" : "h-10 w-10",
        )}
      >
        <Upload className={variant === "hero" ? "h-6 w-6" : "h-5 w-5"} />
      </span>
      <p className="text-sm font-medium text-white">{label}</p>
      <p className="mt-1 text-xs text-[#A1A1AA]">{hint}</p>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="mt-4 h-9 min-h-0 rounded-lg bg-[#FF7A00] px-4 text-sm font-semibold text-white"
      >
        Browse Files
      </button>
      <p className="mt-3 text-[11px] text-[#71717A]">
        MP4, MOV, WEBM · Max {formatBytes(maxBytes)}
      </p>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          fromList(e.target.files).catch(() => {});
          e.target.value = "";
        }}
      />
    </div>
  );
}
