import Link from "next/link";
import { formatDuration, formatInrFromPaise } from "@/lib/utils";

export type VideoCardData = {
  publicId: number;
  title: string;
  durationSec: number;
  pricePaise: number;
  thumbnailUrl?: string | null;
  category?: string | null;
};

export function VideoCard({ video }: { video: VideoCardData }) {
  return (
    <Link
      href={`/${video.publicId}`}
      className="group min-h-0 overflow-hidden rounded-xl border border-border bg-card hover:border-[#3f3f46]"
    >
      <div className="relative aspect-video overflow-hidden bg-secondary">
        {video.thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={video.thumbnailUrl}
            alt={video.title}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-muted-foreground">
            No thumbnail
          </div>
        )}
        <span className="absolute right-2 bottom-2 rounded bg-black/70 px-1.5 py-0.5 text-xs">
          {formatDuration(video.durationSec)}
        </span>
      </div>
      <div className="space-y-1 p-3">
        <h3 className="line-clamp-2 text-sm font-medium leading-snug">{video.title}</h3>
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">{video.category || "Video"}</span>
          <span className="font-medium text-primary">{formatInrFromPaise(video.pricePaise)}</span>
        </div>
      </div>
    </Link>
  );
}
