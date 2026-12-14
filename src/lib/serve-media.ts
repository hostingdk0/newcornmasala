import type { IncomingMessage, ServerResponse } from "node:http";
import { mimeFromKey, storage, verifyMediaToken } from "@/lib/storage";

const MAX_BUFFER_BYTES = 80 * 1024 * 1024;

function mediaKey(key: string | string[]) {
  const parts = Array.isArray(key) ? key : [key];
  return parts
    .map((part) => decodeURIComponent(part))
    .join("/")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "");
}

function parseRangeHeader(header: string | null | undefined) {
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

function applyCors(res: ServerResponse, extra: Record<string, string> = {}) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Range, Content-Type");
  res.setHeader(
    "Access-Control-Expose-Headers",
    "Accept-Ranges, Content-Length, Content-Range, Content-Type",
  );
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  for (const [key, value] of Object.entries(extra)) res.setHeader(key, value);
}

function firstQuery(value: string | string[] | undefined) {
  if (Array.isArray(value)) return value[0] || "";
  return value || "";
}

export async function writeMediaResponse(input: {
  method: string;
  bucket: string;
  key: string | string[];
  exp?: string | string[];
  sig?: string | string[];
  downloadName?: string | string[];
  rangeHeader?: string | string[] | null;
  res: ServerResponse;
}) {
  const { res } = input;
  const method = input.method.toUpperCase();
  if (method === "OPTIONS") {
    applyCors(res);
    res.statusCode = 204;
    res.end();
    return;
  }
  if (method !== "GET" && method !== "HEAD") {
    applyCors(res);
    res.statusCode = 405;
    res.end("Method not allowed");
    return;
  }
  if (input.bucket !== "private" && input.bucket !== "public") {
    applyCors(res);
    res.statusCode = 404;
    res.end("Not found");
    return;
  }

  const bucket = input.bucket;
  const decodedKey = mediaKey(input.key);
  const exp = Number(firstQuery(input.exp) || 0);
  const sig = firstQuery(input.sig);
  const downloadName = firstQuery(input.downloadName) || undefined;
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
    applyCors(res, { "Cache-Control": "private, no-store, no-transform" });
    res.statusCode = 401;
    res.end("Unauthorized");
    return;
  }
  if (bucket === "public" && downloadName && !signedOk) {
    applyCors(res, { "Cache-Control": "private, no-store, no-transform" });
    res.statusCode = 401;
    res.end("Unauthorized");
    return;
  }

  const rangeHeader = parseRangeHeader(
    Array.isArray(input.rangeHeader) ? input.rangeHeader[0] : input.rangeHeader,
  );
  if (rangeHeader === "invalid") {
    applyCors(res);
    res.statusCode = 416;
    res.end("Range Not Satisfiable");
    return;
  }

  try {
    const obj = await storage().getObjectStream({
      key: decodedKey,
      bucket,
      range: rangeHeader || undefined,
    });
    const mime = mimeFromKey(decodedKey, obj.mimeType || "application/octet-stream");
    const isVideo = mime.startsWith("video/");
    applyCors(res);
    res.setHeader("Content-Type", mime);
    res.setHeader(
      "Cache-Control",
      bucket === "private" || isVideo
        ? "private, no-store, no-transform"
        : "public, max-age=86400, stale-while-revalidate=86400, no-transform",
    );
    if (isVideo) {
      res.setHeader("CDN-Cache-Control", "no-store");
      res.setHeader("Surrogate-Control", "no-store");
      res.setHeader("Vary", "Range");
    }
    if (downloadName) {
      res.setHeader("Content-Disposition", `attachment; filename="${downloadName}"`);
    } else if (isVideo || mime.startsWith("image/")) {
      res.setHeader("Content-Disposition", "inline");
    }

    const partial = Boolean(rangeHeader);
    if (partial) {
      res.setHeader("Content-Range", `bytes ${obj.start}-${obj.end}/${obj.total}`);
    }
    res.setHeader("Content-Length", String(obj.sizeBytes));
    res.statusCode = partial ? 206 : 200;
    if (method === "HEAD") {
      res.end();
      return;
    }

    const body =
      obj.sizeBytes <= MAX_BUFFER_BYTES ? await collectBuffer(obj.stream) : null;
    if (body) {
      res.end(body);
      return;
    }
    const nodeStream = obj.stream as NodeJS.ReadableStream;
    nodeStream.pipe(res);
  } catch {
    applyCors(res);
    if (!res.headersSent) {
      res.statusCode = 404;
      res.end("Not found");
    }
  }
}

export function rangeFromIncoming(req: IncomingMessage) {
  const header = req.headers.range;
  return Array.isArray(header) ? header[0] : header;
}
