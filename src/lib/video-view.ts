import { signedMediaPath } from "@/lib/storage";
import type { AssetKind, VideoAsset } from "@prisma/client";

export function assetUrl(
  assets: Array<Pick<VideoAsset, "kind" | "storageKey" | "bucket">>,
  kind: AssetKind,
  ttl?: number,
) {
  const asset = assets.find((a) => a.kind === kind);
  if (!asset) return null;
  return signedMediaPath({
    key: asset.storageKey,
    bucket: asset.bucket as "private" | "public",
    ttlSeconds: ttl ?? (kind === "ORIGINAL" ? 120 : 3600),
  });
}

export function toCard(video: {
  publicId: number;
  title: string;
  durationSec: number;
  pricePaise: number;
  category?: { name: string } | null;
  assets: VideoAsset[];
}) {
  return {
    publicId: video.publicId,
    title: video.title,
    durationSec: video.durationSec,
    pricePaise: video.pricePaise,
    category: video.category?.name ?? null,
    thumbnailUrl: assetUrl(video.assets, "THUMBNAIL", 86400),
  };
}
