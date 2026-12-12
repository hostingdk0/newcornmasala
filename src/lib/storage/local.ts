import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { getEnv } from "@/lib/env";
import { mimeFromKey } from "@/lib/media-mime";
import type { StorageDriver } from "@/lib/storage";

function rootDir() {
  return path.resolve(/* turbopackIgnore: true */ getEnv().storageLocalDir);
}

function objectPath(bucket: "private" | "public", key: string) {
  const safe = key.replace(/\\/g, "/").replace(/^\/+/, "");
  if (safe.includes("..")) throw new Error("Invalid storage key");
  return path.join(/* turbopackIgnore: true */ rootDir(), bucket, safe);
}

export const localStorageDriver: StorageDriver = {
  async putObject({ key, bucket, body, mimeType }) {
    const file = objectPath(bucket, key);
    await fsp.mkdir(path.dirname(file), { recursive: true });
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
    await fsp.writeFile(file, buf);
    return { key, bucket, sizeBytes: buf.length, mimeType };
  },

  async getObjectStream({ key, bucket, range }) {
    const file = objectPath(bucket, key);
    const stat = await fsp.stat(file);
    const total = stat.size;
    const start = range?.start ?? 0;
    const end = Math.min(range?.end ?? total - 1, total - 1);
    const stream = Readable.toWeb(
      fs.createReadStream(file, { start, end }),
    ) as ReadableStream;
    return {
      stream,
      sizeBytes: end - start + 1,
      mimeType: mimeFromKey(key, guessMime(file)),
      start,
      end,
      total,
    };
  },

  async getObjectBuffer({ key, bucket }) {
    const file = objectPath(bucket, key);
    const body = await fsp.readFile(file);
    return { body, mimeType: mimeFromKey(key, guessMime(file)), sizeBytes: body.length };
  },

  async deleteObject({ key, bucket }) {
    const file = objectPath(bucket, key);
    await fsp.rm(file, { force: true });
  },

  async exists({ key, bucket }) {
    try {
      await fsp.access(objectPath(bucket, key));
      return true;
    } catch {
      return false;
    }
  },
};

function guessMime(file: string) {
  const ext = path.extname(file).toLowerCase();
  if (ext === ".mp4") return "video/mp4";
  if (ext === ".webm") return "video/webm";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".m3u8") return "application/vnd.apple.mpegurl";
  return "application/octet-stream";
}
