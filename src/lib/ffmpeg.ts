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

let ffmpegChain = Promise.resolve();

function withFfmpegLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = ffmpegChain.then(fn, fn);
  ffmpegChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function run(bin: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
  ensureExecutable(bin);
  return withFfmpegLock(
    () =>
      new Promise((resolve, reject) => {
        const child = spawn(bin, args, { windowsHide: true });
        let stdout = "";
        let stderr = "";
        const timer = setTimeout(() => {
          child.kill("SIGKILL");
        }, 120_000);
        child.stdout.on("data", (d) => {
          stdout += d.toString();
        });
        child.stderr.on("data", (d) => {
          stderr += d.toString();
        });
        child.on("error", (error) => {
          clearTimeout(timer);
          reject(error);
        });
        child.on("close", (code) => {
          clearTimeout(timer);
          if (code === 0) resolve({ stdout, stderr });
          else reject(new Error(`${path.basename(bin)} failed (${code}): ${stderr.slice(-800)}`));
        });
      }),
  );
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
  const meta = await probeVideo(inputPath);
  return meta.durationSec;
}

export async function probeVideo(inputPath: string): Promise<{
  durationSec: number;
  width: number;
  height: number;
  hasAudio: boolean;
}> {
  const { stdout } = await run(ffprobeBin(), [
    "-v",
    "error",
    "-show_entries",
    "stream=codec_type,codec_name,width,height:format=duration",
    "-of",
    "json",
    inputPath,
  ]);
  let parsed: {
    streams?: { codec_type?: string; codec_name?: string; width?: number; height?: number }[];
    format?: { duration?: string };
  } = {};
  try {
    parsed = JSON.parse(stdout) as typeof parsed;
  } catch {
    parsed = {};
  }
  const duration = Number.parseFloat(parsed.format?.duration || "0");
  const streams = parsed.streams || [];
  const videoStream = streams.find((stream) => stream.codec_type === "video") || streams[0];
  return {
    durationSec: Number.isFinite(duration) ? duration : 0,
    width: Number(videoStream?.width) || 0,
    height: Number(videoStream?.height) || 0,
    hasAudio: streams.some((stream) => stream.codec_type === "audio"),
  };
}

function previewArgs(input: {
  sourcePath: string;
  out: string;
  start: string;
  length: string;
  hasAudio: boolean;
  seek: "input" | "output";
  scale?: string;
  preset: string;
  crf?: string;
  audioBitrate?: string;
  copyAudio?: boolean;
}): string[] {
  const args = ["-y"];
  if (input.seek === "input") {
    args.push("-ss", input.start, "-i", input.sourcePath, "-t", input.length);
  } else {
    args.push("-i", input.sourcePath, "-ss", input.start, "-t", input.length);
  }
  args.push("-map", "0:v:0", "-sn");
  if (input.hasAudio) {
    args.push("-map", "0:a:0");
    if (input.copyAudio) {
      args.push("-c:a", "aac", "-ac", "2", "-ar", "44100", "-b:a", input.audioBitrate || "128k");
    } else {
      args.push(
        "-c:a",
        "aac",
        "-ac",
        "2",
        "-ar",
        "44100",
        "-b:a",
        input.audioBitrate || "128k",
        "-af",
        "aresample=async=1",
      );
    }
  }
  if (input.scale) args.push("-vf", input.scale);
  args.push(
    "-c:v",
    "libx264",
    "-profile:v",
    "baseline",
    "-level",
    "3.1",
    "-preset",
    input.preset,
    "-pix_fmt",
    "yuv420p",
  );
  if (input.crf) args.push("-crf", input.crf);
  args.push("-movflags", "+faststart", "-avoid_negative_ts", "make_zero", input.out);
  return args;
}

async function runPreviewAttempts(bin: string, out: string, attempts: string[][], requireAudio: boolean) {
  let lastError: Error | null = null;
  for (const args of attempts) {
    await fs.promises.rm(out, { force: true }).catch(() => {});
    try {
      await run(bin, args);
      const stat = await fs.promises.stat(out).catch(() => null);
      if (!stat || stat.size < 32) {
        lastError = new Error("FFmpeg produced an empty preview.");
        continue;
      }
      const probed = await probeVideo(out).catch(() => ({
        durationSec: 0,
        width: 0,
        height: 0,
        hasAudio: false,
      }));
      if (requireAudio && !probed.hasAudio) {
        lastError = new Error("Preview was encoded without the original audio.");
        continue;
      }
      if (!probed.durationSec) {
        lastError = new Error("Preview file was created but duration could not be read.");
        continue;
      }
      return probed;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error("FFmpeg failed.");
    }
  }
  throw lastError || new Error("FFmpeg failed.");
}

export async function generatePreview(input: {
  sourcePath: string;
  startSec: number;
  durationSec: number;
}): Promise<{ path: string; durationSec: number; hasAudio: boolean }> {
  const out = path.join(os.tmpdir(), `mc-preview-${crypto.randomUUID()}.mp4`);
  const start = String(Math.max(0, input.startSec));
  const length = String(Math.max(1, input.durationSec));
  const bin = ffmpegBin();
  const source = await probeVideo(input.sourcePath).catch(() => ({
    durationSec: 0,
    width: 0,
    height: 0,
    hasAudio: false,
  }));
  const hasAudio = source.hasAudio;
  const scale = "scale=w=min(1280\\,iw):h=-2,scale=trunc(iw/2)*2:trunc(ih/2)*2";
  const even = "scale=trunc(iw/2)*2:trunc(ih/2)*2";
  const attempts = [
    previewArgs({
      sourcePath: input.sourcePath,
      out,
      start,
      length,
      hasAudio,
      seek: "output",
      scale,
      preset: "veryfast",
      crf: "23",
    }),
    previewArgs({
      sourcePath: input.sourcePath,
      out,
      start,
      length,
      hasAudio,
      seek: "input",
      scale: even,
      preset: "veryfast",
      crf: "23",
    }),
    previewArgs({
      sourcePath: input.sourcePath,
      out,
      start,
      length,
      hasAudio,
      seek: "output",
      scale: even,
      preset: "ultrafast",
      crf: "26",
      audioBitrate: "96k",
    }),
    previewArgs({
      sourcePath: input.sourcePath,
      out,
      start,
      length,
      hasAudio,
      seek: "output",
      preset: "ultrafast",
    }),
  ];
  const probed = await runPreviewAttempts(bin, out, attempts, hasAudio);
  return { path: out, durationSec: Math.max(1, Math.round(probed.durationSec)), hasAudio: probed.hasAudio };
}

function clampSeek(atSec: number, durationSec: number) {
  const requested = Number.isFinite(atSec) ? Math.max(0, atSec) : 0;
  if (!(durationSec > 0.2)) return requested;
  return Math.min(requested, Math.max(durationSec - 0.2, 0));
}

export async function generateThumbnail(input: {
  sourcePath: string;
  atSec?: number;
  durationSec?: number;
}): Promise<string> {
  const out = path.join(os.tmpdir(), `mc-thumb-${crypto.randomUUID()}.jpg`);
  const durationSec =
    input.durationSec && input.durationSec > 0
      ? input.durationSec
      : await probeDuration(input.sourcePath).catch(() => 0);
  const start = clampSeek(input.atSec ?? 0.4, durationSec).toFixed(3);
  const bin = ffmpegBin();
  const even = "scale=trunc(iw/2)*2:trunc(ih/2)*2";
  await runFirst(bin, [
    [
      "-y",
      "-i",
      input.sourcePath,
      "-ss",
      start,
      "-an",
      "-map",
      "0:v:0",
      "-frames:v",
      "1",
      "-f",
      "image2",
      "-update",
      "1",
      "-q:v",
      "2",
      "-vf",
      even,
      out,
    ],
    [
      "-y",
      "-ss",
      start,
      "-i",
      input.sourcePath,
      "-an",
      "-frames:v",
      "1",
      "-f",
      "image2",
      "-update",
      "1",
      "-q:v",
      "2",
      "-vf",
      `${even},format=yuvj420p`,
      out,
    ],
    [
      "-y",
      "-i",
      input.sourcePath,
      "-an",
      "-frames:v",
      "1",
      "-f",
      "image2",
      "-update",
      "1",
      "-q:v",
      "3",
      "-vf",
      even,
      out,
    ],
    [
      "-y",
      "-i",
      input.sourcePath,
      "-an",
      "-frames:v",
      "1",
      "-f",
      "image2",
      "-update",
      "1",
      "-q:v",
      "3",
      out,
    ],
  ]);
  return out;
}

async function frameLooksBlank(file: string) {
  const stat = await fs.promises.stat(file).catch(() => null);
  return !stat || stat.size < 4000;
}

function isNearTimestamp(value: number, used: number[], gap = 0.18) {
  return used.some((item) => Math.abs(item - value) < gap);
}

export async function generateThumbnailOptions(input: {
  sourcePath: string;
  startSec: number;
  durationSec: number;
  count?: number;
  excludeAtSec?: number[];
}): Promise<{ path: string; atSec: number }[]> {
  const count = Math.max(1, input.count ?? 6);
  const span = Math.max(input.durationSec, 0.4);
  const start = Math.max(0, input.startSec);
  const used = [...(input.excludeAtSec || [])];
  const results: { path: string; atSec: number }[] = [];
  const durationSec = await probeDuration(input.sourcePath).catch(() => start + span);
  const pool = input.excludeAtSec?.length ? Math.max(count * 6, 18) : count;
  const candidates: number[] = [];
  for (let i = 0; i < pool; i += 1) {
    const ratio = (i + 0.5) / pool;
    candidates.push(clampSeek(start + span * ratio, durationSec));
  }

  for (const candidate of candidates) {
    if (results.length >= count) break;
    if (isNearTimestamp(candidate, used)) continue;
    let atSec = candidate;
    let pathOut = "";
    for (const nudge of [0, 0.25, 0.55, 0.9]) {
      const attempt = clampSeek(candidate + nudge, durationSec);
      if (nudge && isNearTimestamp(attempt, used)) continue;
      try {
        pathOut = await generateThumbnail({ sourcePath: input.sourcePath, atSec: attempt, durationSec });
        const blank = await frameLooksBlank(pathOut);
        if (!blank) {
          atSec = attempt;
          break;
        }
        await removeTemp(pathOut);
        pathOut = "";
      } catch {
        if (pathOut) await removeTemp(pathOut);
        pathOut = "";
      }
    }
    if (!pathOut) continue;
    used.push(atSec);
    results.push({ path: pathOut, atSec: Math.round(atSec * 10) / 10 });
  }
  if (results.length === 0 && !input.excludeAtSec?.length) {
    const atSec = clampSeek(start + Math.min(1, span / 2), durationSec);
    const fallback = await generateThumbnail({
      sourcePath: input.sourcePath,
      atSec,
      durationSec,
    });
    results.push({ path: fallback, atSec: Math.round(atSec * 10) / 10 });
  }
  return results;
}

export function pickDefaultThumbnail(options: { path: string; atSec: number }[]) {
  return [...options].sort((a, b) => {
    const sa = fs.statSync(a.path).size;
    const sb = fs.statSync(b.path).size;
    return sb - sa;
  })[0];
}

export async function generateSuitableThumbnail(input: {
  sourcePath: string;
  startSec?: number;
  durationSec?: number;
}): Promise<{ path: string; atSec: number }> {
  const durationSec = await probeDuration(input.sourcePath).catch(() => 0);
  const start = Math.max(0, input.startSec ?? 0);
  const span = Math.max(input.durationSec && input.durationSec > 0 ? input.durationSec : Math.max(durationSec - start, 0.4), 0.4);
  const ratios = [0.25, 0.5, 0.12, 0];
  const kept: { path: string; atSec: number; size: number; blank: boolean }[] = [];

  for (const ratio of ratios) {
    const atSec = clampSeek(start + span * ratio, durationSec);
    let pathOut = "";
    try {
      pathOut = await generateThumbnail({ sourcePath: input.sourcePath, atSec, durationSec });
      const size = (await fs.promises.stat(pathOut)).size;
      kept.push({ path: pathOut, atSec, size, blank: await frameLooksBlank(pathOut) });
    } catch {
      if (pathOut) await removeTemp(pathOut);
    }
  }

  const usable = kept.filter((item) => !item.blank);
  const pool = usable.length ? usable : kept;
  if (pool.length === 0) {
    const atSec = clampSeek(start + Math.min(1, span / 2), durationSec);
    const fallback = await generateThumbnail({ sourcePath: input.sourcePath, atSec, durationSec });
    return { path: fallback, atSec };
  }

  pool.sort((a, b) => b.size - a.size);
  const best = pool[0];
  await Promise.all(kept.filter((item) => item.path !== best.path).map((item) => removeTemp(item.path)));
  return { path: best.path, atSec: Math.round(best.atSec * 10) / 10 };
}

export async function writeTempFile(buffer: Buffer, ext: string): Promise<string> {
  const file = path.join(os.tmpdir(), `mc-upload-${crypto.randomUUID()}${ext}`);
  await fs.promises.writeFile(file, buffer);
  return file;
}

export async function removeTemp(file: string) {
  await fs.promises.rm(file, { force: true });
}
