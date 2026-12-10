import { NextRequest } from "next/server";
import { storage, verifyMediaToken } from "@/lib/storage";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ bucket: string; key: string }> },
) {
  const { bucket, key } = await context.params;
  if (bucket !== "private" && bucket !== "public") {
    return new Response("Not found", { status: 404 });
  }
  const decodedKey = decodeURIComponent(key);
  const exp = Number(request.nextUrl.searchParams.get("exp") || 0);
  const sig = request.nextUrl.searchParams.get("sig") || "";
  const downloadName = request.nextUrl.searchParams.get("dl") || undefined;
  if (
    !verifyMediaToken({
      key: decodedKey,
      bucket,
      exp,
      sig,
      downloadName,
    })
  ) {
    return new Response("Unauthorized", { status: 401 });
  }

  const range = request.headers.get("range");
  let rangeSpec: { start: number; end?: number } | undefined;
  if (range) {
    const match = /bytes=(\d+)-(\d+)?/.exec(range);
    if (match) {
      rangeSpec = { start: Number(match[1]), end: match[2] ? Number(match[2]) : undefined };
    }
  }

  const obj = await storage().getObjectStream({
    key: decodedKey,
    bucket,
    range: rangeSpec,
  });

  const headers = new Headers();
  headers.set("Content-Type", obj.mimeType);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", bucket === "private" ? "private, no-store" : "public, max-age=3600");
  if (downloadName) {
    headers.set("Content-Disposition", `attachment; filename="${downloadName}"`);
  }
  if (rangeSpec) {
    headers.set("Content-Range", `bytes ${obj.start}-${obj.end}/${obj.total}`);
    headers.set("Content-Length", String(obj.sizeBytes));
    return new Response(obj.stream as BodyInit, { status: 206, headers });
  }
  headers.set("Content-Length", String(obj.total));
  return new Response(obj.stream as BodyInit, { status: 200, headers });
}
