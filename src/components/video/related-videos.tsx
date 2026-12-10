"use client";

import { useState } from "react";
import Link from "next/link";
import { Play } from "lucide-react";
import { formatDuration, formatInrExact } from "@/lib/utils";

export type RelatedVideo = {
  publicId: number;
  title: string;
  durationSec: number;
  pricePaise: number;
  thumbnailUrl: string | null;
  qualityLabel: string | null;
};

export function RelatedVideos({ videos }: { videos: RelatedVideo[] }) {
  const [expanded, setExpanded] = useState(false);
  if (videos.length === 0) return null;
  const visible = expanded ? videos : videos.slice(0, 8);
  const hasMore = videos.length > 8;

  return (
    <section className="mt-8">
      <div className="border-t border-[#2C2C30] pt-5">
        <h2 className="text-[16px] font-semibold text-[#F4F4F5]">Related Videos</h2>
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          {visible.map((video) => (
            <Link
              key={video.publicId}
              href={`/${video.publicId}`}
              className="group min-h-0 min-w-0"
            >
              <div className="relative aspect-video overflow-hidden rounded-lg bg-[#1C1C20]">
                {video.thumbnailUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={video.thumbnailUrl}
                    alt={video.title}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center">
                    <Play className="h-6 w-6 text-[#A1A1AA]" />
                  </div>
                )}
                <span className="absolute right-1.5 bottom-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[10px] text-[#F4F4F5]">
                  {formatDuration(video.durationSec)}
                </span>
                {video.qualityLabel ? (
                  <span className="absolute top-1.5 left-1.5 rounded bg-black/75 px-1 py-0.5 text-[9px] font-medium tracking-wide text-[#F4F4F5]">
                    HD
                  </span>
                ) : null}
              </div>
              <p className="mt-1.5 line-clamp-2 text-[13px] leading-snug font-medium text-[#F4F4F5]">
                {video.title}
              </p>
              <p className="mt-0.5 text-[13px] font-medium text-[#FF7A00]">
                {formatInrExact(video.pricePaise)}
              </p>
            </Link>
          ))}
        </div>
        {hasMore && !expanded ? (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="mt-4 flex h-10 min-h-0 w-full items-center justify-center rounded-lg border border-[#2C2C30] text-[13px] text-[#F4F4F5]"
          >
            View More Videos
          </button>
        ) : null}
      </div>
    </section>
  );
}
