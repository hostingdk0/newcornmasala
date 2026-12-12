import { signedMediaPath } from "@/lib/storage";
import type { AssetKind, VideoAsset } from "@prisma/client";

export function isCustomThumbnailKey(key: string) {
  return key.includes("thumbnail-custom");
}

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

export function thumbnailOptions(
  assets: Array<Pick<VideoAsset, "id" | "kind" | "storageKey" | "bucket" | "atSec" | "durationSec">>,
) {
  return assets
    .filter((asset) => asset.kind === "THUMBNAIL_OPTION")
    .map((asset) => ({
      id: asset.id,
      atSec: asset.atSec ?? asset.durationSec ?? 0,
      url: signedMediaPath({
        key: asset.storageKey,
        bucket: asset.bucket === "public" ? "public" : "private",
        ttlSeconds: 86400,
      }),
      storageKey: asset.storageKey,
    }))
    .sort((a, b) => a.atSec - b.atSec);
}

export function selectedThumbnailOptionId(
  assets: Array<Pick<VideoAsset, "id" | "kind" | "storageKey">>,
) {
  const selected = assets.find((asset) => asset.kind === "THUMBNAIL");
  if (!selected) return null;
  return (
    assets.find(
      (asset) => asset.kind === "THUMBNAIL_OPTION" && asset.storageKey === selected.storageKey,
    )?.id ?? null
  );
}
