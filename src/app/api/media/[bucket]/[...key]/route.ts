import { NextRequest } from "next/server";
import { mimeFromKey, storage, verifyMediaToken } from "@/lib/storage";

export const runtime = "nodejs";

const MAX_BUFFER_BYTES = 80 * 1024 * 1024;

function corsHeaders() {
  const headers = new Headers();
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Range, Content-Type");
  headers.set(
    "Access-Control-Expose-Headers",
    "Accept-Ranges, Content-Length, Content-Range, Content-Type",
  );
  headers.set("Accept-Ranges", "bytes");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Cross-Origin-Resource-Policy", "cross-origin");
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

function parseRangeHeader(header: string | null) {
  if (!header) return null;
  const match = /bytes=(\d*)-(\d*)/.exec(header);
  if (!match) return null;
  const start = match[1] ? Number(match[1]) : 0;
  const end = match[2] ? Number(match[2]) : undefined;
  if (!Number.isFinite(start) || start < 0) return "invalid" as const;
  if (end != null && (!Number.isFinite(end) || end < start)) return "invalid" as const;
  return { start, end };
}

async function collectBuffer(stream: ReadableStream | NodeJS.ReadableStream): Promise<Buffer> {
  if (Buffer.isBuffer(stream)) return stream;
  const web = stream as ReadableStream<Uint8Array>;
  if (typeof web.getReader === "function") {
    const reader = web.getReader();
    const chunks: Uint8Array[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) chunks.push(value);
    }
    return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
  }
  const chunks: Buffer[] = [];
  for await (const chunk of stream as AsyncIterable<Buffer | Uint8Array | string>) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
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
  const signedOk =
    Boolean(sig) &&
    verifyMediaToken({
      key: decodedKey,
      bucket,
      exp,
      sig,
      downloadName,
    });
  if (bucket === "private" && !signedOk) {
    const headers = corsHeaders();
    headers.set("Cache-Control", "private, no-store");
    return new Response("Unauthorized", { status: 401, headers });
  }
  if (bucket === "public" && downloadName && !signedOk) {
    const headers = corsHeaders();
    headers.set("Cache-Control", "private, no-store");
    return new Response("Unauthorized", { status: 401, headers });
  }

  const rangeHeader = parseRangeHeader(request.headers.get("range"));
  if (rangeHeader === "invalid") {
    const headers = corsHeaders();
    return new Response("Range Not Satisfiable", { status: 416, headers });
  }

  try {
    const obj = await storage().getObjectStream({
      key: decodedKey,
      bucket,
      range: rangeHeader || undefined,
    });
    const mime = mimeFromKey(decodedKey, obj.mimeType || "application/octet-stream");
    const headers = corsHeaders();
    headers.set("Content-Type", mime);
    headers.set(
      "Cache-Control",
      bucket === "private"
        ? "private, no-store, no-transform"
        : "public, max-age=86400, stale-while-revalidate=86400, no-transform",
    );
    if (downloadName) {
      headers.set("Content-Disposition", `attachment; filename="${downloadName}"`);
    } else if (mime.startsWith("video/") || mime.startsWith("image/")) {
      headers.set("Content-Disposition", "inline");
    }

    const partial = Boolean(rangeHeader);
    if (partial) {
      headers.set("Content-Range", `bytes ${obj.start}-${obj.end}/${obj.total}`);
    }
    headers.set("Content-Length", String(obj.sizeBytes));
    const status = partial ? 206 : 200;
    if (method === "HEAD") return new Response(null, { status, headers });

    if (obj.sizeBytes <= MAX_BUFFER_BYTES) {
      const body = await collectBuffer(obj.stream);
      return new Response(Uint8Array.from(body), { status, headers });
    }
    return new Response(obj.stream as BodyInit, { status, headers });
  } catch {
    return new Response("Not found", { status: 404, headers: corsHeaders() });
  }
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
