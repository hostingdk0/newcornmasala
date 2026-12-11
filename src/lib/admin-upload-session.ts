import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";

const ROOT = path.join(os.tmpdir(), "masalacorn-uploads");
export const ADMIN_UPLOAD_CHUNK = 1024 * 1024;

type Meta = {
  filename: string;
  size: number;
  mimeType: string;
  received: number;
  adminId: string;
};

function dirFor(id: string) {
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw new Error("Invalid upload id");
  return path.join(ROOT, id);
}

async function readMeta(id: string): Promise<Meta> {
  const raw = await fs.readFile(path.join(dirFor(id), "meta.json"), "utf8");
  return JSON.parse(raw) as Meta;
}

async function writeMeta(id: string, meta: Meta) {
  await fs.writeFile(path.join(dirFor(id), "meta.json"), JSON.stringify(meta));
}

export async function createAdminUpload(input: {
  filename: string;
  size: number;
  mimeType: string;
  adminId: string;
}) {
  const id = randomUUID();
  const dir = dirFor(id);
  await fs.mkdir(dir, { recursive: true });
  const data = path.join(dir, "data");
  const handle = await fs.open(data, "w");
  await handle.truncate(input.size);
  await handle.close();
  const meta: Meta = {
    filename: input.filename,
    size: input.size,
    mimeType: input.mimeType || "video/mp4",
    received: 0,
    adminId: input.adminId,
  };
  await writeMeta(id, meta);
  return { id, chunkSize: ADMIN_UPLOAD_CHUNK, received: 0, size: input.size };
}

export async function statusAdminUpload(id: string, adminId: string) {
  const meta = await readMeta(id);
  if (meta.adminId !== adminId) throw new Error("Unauthorized");
  return { id, received: meta.received, size: meta.size, chunkSize: ADMIN_UPLOAD_CHUNK };
}

export async function writeAdminUploadChunk(input: {
  id: string;
  adminId: string;
  start: number;
  body: Buffer;
  total: number;
}) {
  const meta = await readMeta(input.id);
  if (meta.adminId !== input.adminId) throw new Error("Unauthorized");
  if (input.total !== meta.size) throw new Error("Size mismatch");
  if (input.start !== meta.received) {
    return { id: input.id, received: meta.received, size: meta.size, ok: false as const };
  }
  const handle = await fs.open(path.join(dirFor(input.id), "data"), "r+");
  await handle.write(input.body, 0, input.body.length, input.start);
  await handle.close();
  meta.received = input.start + input.body.length;
  await writeMeta(input.id, meta);
  return { id: input.id, received: meta.received, size: meta.size, ok: true as const };
}

export async function finalizeAdminUpload(id: string, adminId: string) {
  const meta = await readMeta(id);
  if (meta.adminId !== adminId) throw new Error("Unauthorized");
  if (meta.received < meta.size) throw new Error("Upload is incomplete");
  return {
    filePath: path.join(dirFor(id), "data"),
    filename: meta.filename,
    mimeType: meta.mimeType,
    size: meta.size,
  };
}
