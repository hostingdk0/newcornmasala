import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import ffmpegStatic from "ffmpeg-static";
import ffprobeStatic from "ffprobe-static";
import { getEnv } from "@/lib/env";

function ffmpegBin() {
  const envPath = getEnv().ffmpegPath;
  if (envPath && envPath !== "ffmpeg") return envPath;
  return ffmpegStatic || "ffmpeg";
}

function ffprobeBin() {
  const envPath = getEnv().ffprobePath;
  if (envPath && envPath !== "ffprobe") return envPath;
  return ffprobeStatic?.path || "ffprobe";
}

function ensureExecutable(bin: string) {
  if (process.platform === "win32") return;
  try {
    fs.chmodSync(bin, 0o755);
  } catch {
    // Bundled binaries are usually already executable.
  }
}

function run(bin: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
  ensureExecutable(bin);
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { windowsHide: true });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => {
      stdout += d.toString();
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${path.basename(bin)} failed (${code}): ${stderr.slice(-800)}`));
    });
  });
}

async function runFirst(bin: string, attempts: string[][]): Promise<void> {
  let lastError: Error | null = null;
  for (const args of attempts) {
    const out = args[args.length - 1];
    await fs.promises.rm(out, { force: true }).catch(() => {});
    try {
      await run(bin, args);
      const stat = await fs.promises.stat(out).catch(() => null);
      if (stat && stat.size > 32) return;
      lastError = new Error("FFmpeg produced an empty file.");
    } catch (error) {
      lastError = error instanceof Error ? error : new Error("FFmpeg failed.");
    }
  }
  throw lastError || new Error("FFmpeg failed.");
}

export async function hasFfmpeg(): Promise<boolean> {
  try {
    await run(ffmpegBin(), ["-version"]);
    return true;
  } catch {
    return false;
  }
}

export async function probeDuration(inputPath: string): Promise<number> {
  const { stdout } = await run(ffprobeBin(), [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=noprint_wrappers=1:nokey=1",
    inputPath,
  ]);
  const duration = Number.parseFloat(stdout.trim());
  return Number.isFinite(duration) ? Math.round(duration) : 0;
}

export async function generatePreview(input: {
  sourcePath: string;
  startSec: number;
  durationSec: number;
}): Promise<{ path: string; durationSec: number }> {
  const out = path.join(os.tmpdir(), `mc-preview-${crypto.randomUUID()}.mp4`);
  const start = String(Math.max(0, input.startSec));
  const length = String(Math.max(1, input.durationSec));
  const bin = ffmpegBin();
  // Commas in filter expressions must be escaped. Quotes are literal when spawned without a shell.
  const scale = "scale=w=min(1280\\,iw):h=-2";
  await runFirst(bin, [
    [
      "-y",
      "-ss",
      start,
      "-i",
      input.sourcePath,
      "-t",
      length,
      "-vf",
      scale,
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-pix_fmt",
      "yuv420p",
      "-crf",
      "23",
      "-c:a",
      "aac",
      "-ac",
      "2",
      "-ar",
      "44100",
      "-b:a",
      "128k",
      "-movflags",
      "+faststart",
      out,
    ],
    [
      "-y",
      "-ss",
      start,
      "-i",
      input.sourcePath,
      "-t",
      length,
      "-vf",
      "scale=trunc(iw/2)*2:trunc(ih/2)*2",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-pix_fmt",
      "yuv420p",
      "-an",
      "-movflags",
      "+faststart",
      out,
    ],
    [
      "-y",
      "-ss",
      start,
      "-i",
      input.sourcePath,
      "-t",
      length,
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-pix_fmt",
      "yuv420p",
      "-an",
      "-movflags",
      "+faststart",
      out,
    ],
    [
      "-y",
      "-ss",
      start,
      "-i",
      input.sourcePath,
      "-t",
      length,
      "-c",
      "copy",
      "-avoid_negative_ts",
      "make_zero",
      "-movflags",
      "+faststart",
      out,
    ],
  ]);
  const durationSec = await probeDuration(out);
  if (!durationSec) throw new Error("Preview file was created but duration could not be read.");
  return { path: out, durationSec };
}

export async function generateThumbnail(input: {
  sourcePath: string;
  atSec?: number;
}): Promise<string> {
  const out = path.join(os.tmpdir(), `mc-thumb-${crypto.randomUUID()}.jpg`);
  const start = String(Math.max(0, input.atSec ?? 1));
  const bin = ffmpegBin();
  await runFirst(bin, [
    [
      "-y",
      "-ss",
      start,
      "-i",
      input.sourcePath,
      "-frames:v",
      "1",
      "-q:v",
      "3",
      "-vf",
      "scale=w=min(1280\\,iw):h=-2",
      out,
    ],
    [
      "-y",
      "-ss",
      start,
      "-i",
      input.sourcePath,
      "-frames:v",
      "1",
      "-q:v",
      "3",
      out,
    ],
  ]);
  return out;
}

export async function writeTempFile(buffer: Buffer, ext: string): Promise<string> {
  const file = path.join(os.tmpdir(), `mc-upload-${crypto.randomUUID()}${ext}`);
  await fs.promises.writeFile(file, buffer);
  return file;
}

export async function removeTemp(file: string) {
  await fs.promises.rm(file, { force: true });
}
