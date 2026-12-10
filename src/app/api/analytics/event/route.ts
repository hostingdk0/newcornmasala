import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getOrCreateVisitorId } from "@/lib/session";
import { trackEvent } from "@/lib/analytics";
import { parsePublicId } from "@/lib/short-id";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const publicId = parsePublicId(String(body?.publicId || ""));
  const event = body?.event === "preview_play" ? "preview_play" : null;
  if (!publicId || !event) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const video = await prisma.video.findFirst({
    where: { publicId, status: "PUBLISHED" },
    select: { id: true },
  });
  if (!video) return NextResponse.json({ ok: false }, { status: 404 });
  const visitorId = await getOrCreateVisitorId();
  await trackEvent({ videoId: video.id, event, visitorId, path: `/${publicId}` });
  return NextResponse.json({ ok: true });
}
