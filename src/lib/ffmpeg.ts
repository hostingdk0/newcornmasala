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

function run(bin: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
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
  try {
    await run(ffmpegBin(), [
      "-y",
      "-ss",
      start,
      "-i",
      input.sourcePath,
      "-t",
      length,
      "-vf",
      "scale='min(1280,iw)':-2",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "23",
      "-c:a",
      "aac",
      "-ac",
      "2",
      "-b:a",
      "128k",
      "-movflags",
      "+faststart",
      out,
    ]);
  } catch {
    await run(ffmpegBin(), [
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
      "veryfast",
      "-an",
      "-movflags",
      "+faststart",
      out,
    ]);
  }
  const durationSec = await probeDuration(out);
  if (!durationSec) throw new Error("Preview file was created but duration could not be read.");
  return { path: out, durationSec };
}

export async function generateThumbnail(input: {
  sourcePath: string;
  atSec?: number;
}): Promise<string> {
  const out = path.join(os.tmpdir(), `mc-thumb-${crypto.randomUUID()}.jpg`);
  await run(ffmpegBin(), [
    "-y",
    "-ss",
    String(Math.max(0, input.atSec ?? 1)),
    "-i",
    input.sourcePath,
    "-frames:v",
    "1",
    "-q:v",
    "3",
    "-vf",
    "scale='min(1280,iw)':-2",
    out,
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
