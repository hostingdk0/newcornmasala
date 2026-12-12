import { Readable } from "node:stream";
import { supabaseAdmin, supabaseBucket } from "@/lib/supabase";
import { mimeFromKey } from "@/lib/media-mime";
import type { StorageDriver } from "@/lib/storage";

export const supabaseStorageDriver: StorageDriver = {
  async putObject({ key, bucket, body, mimeType }) {
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
    const { error } = await supabaseAdmin()
      .storage.from(supabaseBucket(bucket))
      .upload(key, buf, { contentType: mimeType, upsert: true });
    if (error) throw new Error(error.message);
    return { key, bucket, sizeBytes: buf.length, mimeType };
  },

  async getObjectStream({ key, bucket, range }) {
    const { data, error } = await supabaseAdmin()
      .storage.from(supabaseBucket(bucket))
      .download(key);
    if (error || !data) throw new Error(error?.message || "Not found");
    const buf = Buffer.from(await data.arrayBuffer());
    const total = buf.length;
    const start = range?.start ?? 0;
    const end = Math.min(range?.end ?? total - 1, total - 1);
    const slice = buf.subarray(start, end + 1);
    return {
      stream: Readable.toWeb(Readable.from(slice)) as ReadableStream,
      sizeBytes: slice.length,
      mimeType: mimeFromKey(key, data.type || "application/octet-stream"),
      start,
      end,
      total,
    };
  },

  async getObjectBuffer({ key, bucket }) {
    const { data, error } = await supabaseAdmin()
      .storage.from(supabaseBucket(bucket))
      .download(key);
    if (error || !data) throw new Error(error?.message || "Not found");
    const body = Buffer.from(await data.arrayBuffer());
    return {
      body,
      mimeType: mimeFromKey(key, data.type || "application/octet-stream"),
      sizeBytes: body.length,
    };
  },

  async deleteObject({ key, bucket }) {
    await supabaseAdmin().storage.from(supabaseBucket(bucket)).remove([key]);
  },

  async exists({ key, bucket }) {
    const dir = key.includes("/") ? key.slice(0, key.lastIndexOf("/")) : "";
    const name = key.includes("/") ? key.slice(key.lastIndexOf("/") + 1) : key;
    const { data, error } = await supabaseAdmin()
      .storage.from(supabaseBucket(bucket))
      .list(dir || undefined);
    if (error) return false;
    return (data || []).some((item) => item.name === name);
  },

  async signDirectUrl({ key, bucket, expiresIn, downloadName }) {
    const { data, error } = await supabaseAdmin()
      .storage.from(supabaseBucket(bucket))
      .createSignedUrl(key, expiresIn, downloadName ? { download: downloadName } : undefined);
    if (error) return null;
    return data.signedUrl;
  },
};
