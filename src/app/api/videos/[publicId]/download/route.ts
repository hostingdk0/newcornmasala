import { NextRequest, NextResponse } from "next/server";
import { parsePublicId } from "@/lib/short-id";
import { getPublishedVideo, hasEntitlement } from "@/lib/access";
import { getSettings } from "@/lib/settings";
import { signedMediaPath } from "@/lib/storage";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ publicId: string }> },
) {
  const { publicId: raw } = await context.params;
  const publicId = parsePublicId(raw);
  if (!publicId) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const video = await getPublishedVideo(publicId);
  if (!video) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const settings = await getSettings();
  if (!video.allowDownload || !settings.downloadsEnabled) {
    return NextResponse.json({ error: "Downloads are disabled for this video." }, { status: 403 });
  }
  const entitled = await hasEntitlement(video.id);
  if (!entitled) {
    return NextResponse.json({ error: "Purchase required." }, { status: 403 });
  }
  const original = video.assets.find((a) => a.kind === "ORIGINAL");
  if (!original) return NextResponse.json({ error: "File missing." }, { status: 404 });
  const url = signedMediaPath({
    key: original.storageKey,
    bucket: "private",
    ttlSeconds: 60,
    downloadName: `${video.publicId}.mp4`,
  });
  return NextResponse.redirect(new URL(url, process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"));
}
