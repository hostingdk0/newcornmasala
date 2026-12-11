import { createWriteStream } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { finalizeAdminUpload } from "@/lib/admin-upload-session";

export async function writeIncomingFile(file: File, dest: string) {
  await fs.mkdir(path.dirname(dest), { recursive: true });
  const web = file.stream() as unknown as import("node:stream/web").ReadableStream;
  await pipeline(Readable.fromWeb(web), createWriteStream(dest));
}

export async function resolveAdminVideoSource(form: FormData, adminId: string) {
  const chunkId = String(form.get("chunkUploadId") || "").trim();
  if (chunkId) {
    const done = await finalizeAdminUpload(chunkId, adminId);
    return {
      sourcePath: done.filePath,
      filename: done.filename,
      mimeType: done.mimeType,
      size: done.size,
    };
  }
  const videoFile = form.get("video") as File | null;
  if (!videoFile || videoFile.size < 1) return null;
  const ext = path.extname(videoFile.name) || ".mp4";
  const sourcePath = path.join(
    os.tmpdir(),
    "masalacorn",
    `${Date.now()}-${Math.random().toString(16).slice(2)}${ext}`,
  );
  await writeIncomingFile(videoFile, sourcePath);
  return {
    sourcePath,
    filename: videoFile.name,
    mimeType: videoFile.type || "video/mp4",
    size: videoFile.size,
  };
}
