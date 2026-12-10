import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Readable } from "node:stream";
import { getEnv } from "@/lib/env";
import type { StorageDriver } from "@/lib/storage";

function client() {
  const env = getEnv().s3;
  return new S3Client({
    region: env.region,
    endpoint: env.endpoint || undefined,
    forcePathStyle: env.forcePathStyle,
    credentials: env.accessKeyId
      ? {
          accessKeyId: env.accessKeyId,
          secretAccessKey: env.secretAccessKey,
        }
      : undefined,
  });
}

function bucketName(visibility: "private" | "public") {
  const base = getEnv().s3.bucket;
  return visibility === "public" ? `${base}-public` : base;
}

function prefixedKey(visibility: "private" | "public", key: string) {
  return `${visibility}/${key}`;
}

export const s3StorageDriver: StorageDriver = {
  async putObject({ key, bucket, body, mimeType }) {
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
    await client().send(
      new PutObjectCommand({
        Bucket: bucketName(bucket),
        Key: prefixedKey(bucket, key),
        Body: buf,
        ContentType: mimeType,
      }),
    );
    return { key, bucket, sizeBytes: buf.length, mimeType };
  },

  async getObjectStream({ key, bucket, range }) {
    const rangeHeader =
      range != null
        ? `bytes=${range.start}-${range.end ?? ""}`
        : undefined;
    const res = await client().send(
      new GetObjectCommand({
        Bucket: bucketName(bucket),
        Key: prefixedKey(bucket, key),
        Range: rangeHeader,
      }),
    );
    const body = res.Body as Readable;
    const total = Number(res.ContentLength || 0);
    return {
      stream: Readable.toWeb(body) as ReadableStream,
      sizeBytes: total,
      mimeType: res.ContentType || "application/octet-stream",
      start: range?.start ?? 0,
      end: (range?.start ?? 0) + total - 1,
      total,
    };
  },

  async getObjectBuffer({ key, bucket }) {
    const res = await client().send(
      new GetObjectCommand({
        Bucket: bucketName(bucket),
        Key: prefixedKey(bucket, key),
      }),
    );
    const bytes = await res.Body?.transformToByteArray();
    const body = Buffer.from(bytes || []);
    return {
      body,
      mimeType: res.ContentType || "application/octet-stream",
      sizeBytes: body.length,
    };
  },

  async deleteObject({ key, bucket }) {
    await client().send(
      new DeleteObjectCommand({
        Bucket: bucketName(bucket),
        Key: prefixedKey(bucket, key),
      }),
    );
  },

  async exists({ key, bucket }) {
    try {
      await client().send(
        new HeadObjectCommand({
          Bucket: bucketName(bucket),
          Key: prefixedKey(bucket, key),
        }),
      );
      return true;
    } catch {
      return false;
    }
  },

  async signDirectUrl({ key, bucket, expiresIn, downloadName }) {
    return getSignedUrl(
      client(),
      new GetObjectCommand({
        Bucket: bucketName(bucket),
        Key: prefixedKey(bucket, key),
        ResponseContentDisposition: downloadName
          ? `attachment; filename="${downloadName}"`
          : undefined,
      }),
      { expiresIn },
    );
  },
};
