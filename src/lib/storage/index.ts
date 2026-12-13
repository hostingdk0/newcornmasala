import { createHmac, timingSafeEqual } from "node:crypto";
import { getEnv } from "@/lib/env";
import { mimeFromKey } from "@/lib/media-mime";
import { localStorageDriver } from "@/lib/storage/local";
import { s3StorageDriver } from "@/lib/storage/s3";
import { supabaseStorageDriver } from "@/lib/storage/supabase";

export { mimeFromKey };

export type StoredObject = {
  key: string;
  bucket: "private" | "public";
  sizeBytes: number;
  mimeType: string;
};

export type StorageDriver = {
  putObject: (input: {
    key: string;
    bucket: "private" | "public";
    body: Buffer | Uint8Array;
    mimeType: string;
  }) => Promise<StoredObject>;
  getObjectStream: (input: {
    key: string;
    bucket: "private" | "public";
    range?: { start: number; end?: number };
  }) => Promise<{
    stream: ReadableStream | NodeJS.ReadableStream;
    sizeBytes: number;
    mimeType: string;
    start: number;
    end: number;
    total: number;
  }>;
  getObjectBuffer: (input: {
    key: string;
    bucket: "private" | "public";
  }) => Promise<{ body: Buffer; mimeType: string; sizeBytes: number }>;
  deleteObject: (input: { key: string; bucket: "private" | "public" }) => Promise<void>;
  exists: (input: { key: string; bucket: "private" | "public" }) => Promise<boolean>;
  signDirectUrl?: (input: {
    key: string;
    bucket: "private" | "public";
    expiresIn: number;
    downloadName?: string;
  }) => Promise<string | null>;
};

export function storage(): StorageDriver {
  const env = getEnv();
  if (env.storageDriver === "s3") return s3StorageDriver;
  if (env.storageDriver === "supabase") return supabaseStorageDriver;
  return localStorageDriver;
}

export function signMediaToken(input: {
  key: string;
  bucket: "private" | "public";
  exp: number;
  downloadName?: string;
}) {
  const payload = `${input.bucket}:${input.key}:${input.exp}:${input.downloadName || ""}`;
  return createHmac("sha256", getEnv().mediaSigningSecret).update(payload).digest("hex");
}

export function verifyMediaToken(input: {
  key: string;
  bucket: "private" | "public";
  exp: number;
  sig: string;
  downloadName?: string;
}) {
  if (Date.now() / 1000 > input.exp) return false;
  const expected = signMediaToken(input);
  const a = Buffer.from(expected);
  const b = Buffer.from(input.sig);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function encodedMediaKey(key: string) {
  return key
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .split("/")
    .filter((part) => part && part !== "..")
    .map((part) => encodeURIComponent(part))
    .join("/");
}

export function signedMediaPath(input: {
  key: string;
  bucket: "private" | "public";
  ttlSeconds?: number;
  downloadName?: string;
}) {
  const env = getEnv();
  const exp = Math.floor(Date.now() / 1000) + (input.ttlSeconds ?? env.mediaTtlSeconds);
  const sig = signMediaToken({ ...input, exp });
  const params = new URLSearchParams({
    exp: String(exp),
    sig,
  });
  if (input.downloadName) params.set("dl", input.downloadName);
  return `/api/media/${input.bucket}/${encodedMediaKey(input.key)}?${params.toString()}`;
}

export function publicMediaPath(input: {
  key: string;
  bucket: "private" | "public";
  ttlSeconds?: number;
  downloadName?: string;
}) {
  if (input.bucket !== "public") return signedMediaPath(input);
  if (input.downloadName) return signedMediaPath(input);
  return `/api/media/public/${encodedMediaKey(input.key)}`;
}

export async function resolvePlaybackUrl(input: {
  key: string;
  bucket: "private" | "public";
  downloadName?: string;
  ttlSeconds?: number;
}) {
  const env = getEnv();
  const driver = storage();
  if (driver.signDirectUrl) {
    const direct = await driver.signDirectUrl({
      key: input.key,
      bucket: input.bucket,
      expiresIn: input.ttlSeconds ?? env.mediaTtlSeconds,
      downloadName: input.downloadName,
    });
    if (direct) return direct;
  }
  return signedMediaPath(input);
}
