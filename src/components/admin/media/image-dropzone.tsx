"use client";

import { useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatBytes } from "@/lib/utils";
import { readImageMeta, type ImageMeta } from "@/lib/media-meta";

type Props = {
  file: File | null;
  meta: ImageMeta | null;
  objectUrl: string | null;
  existingUrl?: string | null;
  existingName?: string | null;
  maxBytes: number;
  uploading?: boolean;
  progress?: number;
  status?: string | null;
  onSelect: (file: File | null, meta: ImageMeta | null, objectUrl: string | null) => void;
};

export function ImageDropzone({
  file,
  meta,
  objectUrl,
  existingUrl,
  existingName,
  maxBytes,
  uploading = false,
  progress,
  status,
  onSelect,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const preview = objectUrl || existingUrl || null;

  async function apply(next: File | null) {
    if (!next) {
      onSelect(null, null, null);
      return;
    }
    if (next.size > maxBytes) return;
    const nextMeta = await readImageMeta(next).catch(() => ({ width: 0, height: 0 }));
    onSelect(next, nextMeta, URL.createObjectURL(next));
  }

  if (preview) {
    return (
      <div className="overflow-hidden rounded-xl border border-[#2C2C30] bg-[#0c0c0e]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={preview} alt="" className="aspect-video w-full object-cover" />
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-white">{file?.name || existingName || "thumbnail.jpg"}</p>
            <p className="text-[11px] text-[#A1A1AA]">
              {uploading
                ? `Uploading${progress != null ? ` ${progress}%` : "…"}`
                : status || (file ? formatBytes(file.size) : null)}
              {!uploading && meta?.width ? ` · ${meta.width}×${meta.height}` : ""}
            </p>
          </div>
          <div className="flex shrink-0">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="h-8 min-h-0 px-2 text-xs text-[#FF7A00]"
            >
              Replace
            </button>
            <button
              type="button"
              aria-label="Remove thumbnail"
              onClick={() => onSelect(null, null, null)}
              className="inline-flex h-8 w-8 min-h-0 items-center justify-center text-[#A1A1AA]"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/*,image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            apply(e.target.files?.[0] || null).catch(() => {});
            e.target.value = "";
          }}
        />
      </div>
    );
  }

  return (
    <button
      type="button"
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        apply(e.dataTransfer.files[0] || null).catch(() => {});
      }}
      onClick={() => inputRef.current?.click()}
      className={cn(
        "flex min-h-[140px] w-full flex-col items-center justify-center rounded-xl border border-dashed px-3 py-6 text-center",
        drag ? "border-[#FF7A00] bg-[#FF7A00]/8" : "border-[#2C2C30] bg-[#0c0c0e] hover:border-[#FF7A00]/70",
      )}
    >
      <span className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-[#FF7A00]/12 text-[#FF7A00]">
        <ImagePlus className="h-5 w-5" />
      </span>
      <p className="text-sm font-medium text-white">Upload thumbnail</p>
      <p className="mt-1 text-xs text-[#A1A1AA]">Tap to choose from your gallery</p>
      <p className="mt-2 text-[11px] text-[#71717A]">JPG, PNG, WEBP</p>
      <input
        ref={inputRef}
        type="file"
        accept="image/*,image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          apply(e.target.files?.[0] || null).catch(() => {});
          e.target.value = "";
        }}
      />
    </button>
  );
}
