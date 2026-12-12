import { NextRequest } from "next/server";
import { mimeFromKey, storage, verifyMediaToken } from "@/lib/storage";

export const runtime = "nodejs";

function corsHeaders() {
  const headers = new Headers();
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Range, Content-Type");
  headers.set(
    "Access-Control-Expose-Headers",
    "Accept-Ranges, Content-Length, Content-Range, Content-Type",
  );
  return headers;
}

function mediaKey(key: string | string[]) {
  const parts = Array.isArray(key) ? key : [key];
  return parts
    .map((part) => decodeURIComponent(part))
    .join("/")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "");
}

async function serve(
  request: NextRequest,
  bucketRaw: string,
  keyRaw: string | string[],
  method: "GET" | "HEAD",
) {
  if (bucketRaw !== "private" && bucketRaw !== "public") {
    return new Response("Not found", { status: 404 });
  }
  const bucket = bucketRaw;
  const decodedKey = mediaKey(keyRaw);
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
    return new Response("Unauthorized", { status: 401, headers: corsHeaders() });
  }

  const range = request.headers.get("range");
  let rangeSpec: { start: number; end?: number } | undefined;
  if (range && method === "GET") {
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

  const mime = mimeFromKey(decodedKey, obj.mimeType || "application/octet-stream");
  const headers = corsHeaders();
  headers.set("Content-Type", mime);
  headers.set("Accept-Ranges", "bytes");
  headers.set(
    "Cache-Control",
    bucket === "private" ? "private, no-store" : "public, max-age=3600",
  );
  if (downloadName) {
    headers.set("Content-Disposition", `attachment; filename="${downloadName}"`);
  }
  if (rangeSpec) {
    headers.set("Content-Range", `bytes ${obj.start}-${obj.end}/${obj.total}`);
    headers.set("Content-Length", String(obj.sizeBytes));
    if (method === "HEAD") return new Response(null, { status: 206, headers });
    return new Response(obj.stream as BodyInit, { status: 206, headers });
  }
  headers.set("Content-Length", String(obj.total));
  if (method === "HEAD") return new Response(null, { status: 200, headers });
  return new Response(obj.stream as BodyInit, { status: 200, headers });
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function HEAD(
  request: NextRequest,
  context: { params: Promise<{ bucket: string; key: string[] }> },
) {
  const { bucket, key } = await context.params;
  return serve(request, bucket, key, "HEAD");
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ bucket: string; key: string[] }> },
) {
  const { bucket, key } = await context.params;
  return serve(request, bucket, key, "GET");
}
