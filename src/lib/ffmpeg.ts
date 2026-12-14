import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import ffmpegStatic from "ffmpeg-static";
import ffprobeStatic from "ffprobe-static";
import { getEnv } from "@/lib/env";
import { sniffImageMime } from "@/lib/media-mime";

function ffmpegBin() {
  const envPath = getEnv().ffmpegPath;
  if (envPath && envPath !== "ffmpeg" && fs.existsSync(envPath)) return envPath;
  if (ffmpegStatic && fs.existsSync(ffmpegStatic)) return ffmpegStatic;
  if (envPath && envPath !== "ffmpeg") return envPath;
  return "ffmpeg";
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

function cpuThreads() {
  return 1;
}

function even(value: number) {
  if (!Number.isFinite(value) || value <= 0) return 2;
  return Math.max(2, Math.floor(value / 2) * 2);
}

export function fitPreviewSize(
  width: number,
  height: number,
  maxEdge = 1280,
): { width: number; height: number; scale: number } {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const scale = Math.min(1, maxEdge / Math.max(w, h));
  return { width: even(w * scale), height: even(h * scale), scale };
}

export function previewScaleFilter(width: number, height: number) {
  return `scale=${even(width)}:${even(height)},setsar=1,format=yuv420p`;
}

export const PREVIEW_SCALE_FILTER = previewScaleFilter(720, 1280);

/** The previous preview scale. 1440×2560 becomes 1280×2276, which exceeds H.264 level 3.1 MaxFS (3600 MBs). */
export const LEGACY_UNSAFE_SCALE_FILTER = "scale='min(1280,iw)':-2";

let ffmpegChain = Promise.resolve();

function withFfmpegLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = ffmpegChain.then(fn, fn);
  ffmpegChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

export type FfmpegAttemptLog = {
  bin: string;
  args: string[];
  command: string;
  code: number | null;
  stderr: string;
  stdout: string;
};

export class FfmpegError extends Error {
  logs: FfmpegAttemptLog[];
  lastCommand: string;
  lastStderr: string;

  constructor(message: string, logs: FfmpegAttemptLog[] = []) {
    super(message);
    this.name = "FfmpegError";
    this.logs = logs;
    this.lastCommand = logs.at(-1)?.command || "";
    this.lastStderr = logs.at(-1)?.stderr || "";
  }
}

function summarizeStderr(stderr: string) {
  const lines = stderr.split(/\r?\n/);
  const important = lines.filter((line) =>
    /error while|invalid argument|not divisible|level limit|frame MB size|Could not open encoder|Conversion failed|Nothing was written|Unknown encoder|No option|not found|Generic error in an external library|failed to/i.test(
      line,
    ),
  );
  const tail = lines.filter(Boolean).slice(-24);
  const body = important.length ? `${important.join("\n")}\n---\n${tail.join("\n")}` : tail.join("\n");
  return body.slice(0, 4000);
}

export function formatFfmpegLog(logs: FfmpegAttemptLog[]) {
  return logs
    .map((log, index) =>
      [`--- attempt ${index + 1} exit ${log.code} ---`, log.command, summarizeStderr(log.stderr) || log.stderr.slice(-2500)].join(
        "\n",
      ),
    )
    .join("\n\n")
    .slice(0, 12000);
}

function quoteArg(arg: string) {
  if (/^[a-zA-Z0-9_./:=+-]+$/.test(arg)) return arg;
  return `"${arg.replace(/"/g, '\\"')}"`;
}

function commandLine(bin: string, args: string[]) {
  return [bin, ...args].map(quoteArg).join(" ");
}

async function run(
  bin: string,
  args: string[],
  timeoutMs = 180_000,
): Promise<{ stdout: string; stderr: string; log: FfmpegAttemptLog }> {
  ensureExecutable(bin);
  return withFfmpegLock(
    () =>
      new Promise((resolve, reject) => {
        const child = spawn(bin, args, { windowsHide: true });
        let stdout = "";
        let stderr = "";
        const timer = setTimeout(() => {
          child.kill("SIGKILL");
        }, timeoutMs);
        child.stdout.on("data", (d) => {
          stdout += d.toString();
          if (stdout.length > 200_000) stdout = stdout.slice(-100_000);
        });
        child.stderr.on("data", (d) => {
          stderr += d.toString();
          if (stderr.length > 400_000) stderr = stderr.slice(-200_000);
        });
        child.on("error", (error) => {
          clearTimeout(timer);
          reject(error);
        });
        child.on("close", (code) => {
          clearTimeout(timer);
          const log: FfmpegAttemptLog = {
            bin,
            args,
            command: commandLine(bin, args),
            code,
            stderr,
            stdout,
          };
          if (code === 0) resolve({ stdout, stderr, log });
          else {
            reject(
              new FfmpegError(
                `${path.basename(bin)} failed (${code}): ${summarizeStderr(stderr) || stderr.slice(-2000)}`,
                [log],
              ),
            );
          }
        });
      }),
  );
}

export async function hasFfmpeg(): Promise<boolean> {
  try {
    await run(ffmpegBin(), ["-version"], 15_000);
    return true;
  } catch {
    return false;
  }
}

export async function ffmpegVersion(): Promise<string> {
  try {
    const { stdout, stderr } = await run(ffmpegBin(), ["-version"], 15_000);
    return (stdout || stderr).split(/\r?\n/)[0] || "unknown";
  } catch {
    return "unavailable";
  }
}

function parseRotation(stream: {
  tags?: Record<string, string>;
  side_data_list?: Array<{ rotation?: number | string; side_data_type?: string }>;
}) {
  const tagged = Number.parseFloat(stream.tags?.rotate || "");
  if (Number.isFinite(tagged)) return ((tagged % 360) + 360) % 360;
  const side = stream.side_data_list?.find((item) => item.rotation != null);
  const fromSide = Number.parseFloat(String(side?.rotation ?? ""));
  if (Number.isFinite(fromSide)) return ((fromSide % 360) + 360) % 360;
  return 0;
}

export async function probeVideo(inputPath: string): Promise<{
  durationSec: number;
  width: number;
  height: number;
  displayWidth: number;
  displayHeight: number;
  hasAudio: boolean;
  videoCodec: string;
  audioCodec: string | null;
  pixFmt: string;
  fps: number;
  rotation: number;
}> {
  const { stdout } = await run(ffprobeBin(), [
    "-v",
    "error",
    "-show_entries",
    "stream=codec_type,codec_name,width,height,pix_fmt,avg_frame_rate,tags,side_data_list:format=duration",
    "-of",
    "json",
    inputPath,
  ]);
  let parsed: {
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      width?: number;
      height?: number;
      pix_fmt?: string;
      avg_frame_rate?: string;
      tags?: Record<string, string>;
      side_data_list?: Array<{ rotation?: number | string }>;
    }>;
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
  const audioStream = streams.find((stream) => stream.codec_type === "audio");
  const width = Number(videoStream?.width) || 0;
  const height = Number(videoStream?.height) || 0;
  const rotation = parseRotation(videoStream || {});
  const swapped = rotation === 90 || rotation === 270;
  const fpsParts = String(videoStream?.avg_frame_rate || "0/1").split("/");
  const fps = Number(fpsParts[0]) / Math.max(1, Number(fpsParts[1]) || 1);
  return {
    durationSec: Number.isFinite(duration) ? duration : 0,
    width,
    height,
    displayWidth: swapped ? height : width,
    displayHeight: swapped ? width : height,
    hasAudio: Boolean(audioStream),
    videoCodec: videoStream?.codec_name || "",
    audioCodec: audioStream?.codec_name || null,
    pixFmt: videoStream?.pix_fmt || "",
    fps: Number.isFinite(fps) ? fps : 0,
    rotation,
  };
}

export async function probeDuration(inputPath: string): Promise<number> {
  const meta = await probeVideo(inputPath);
  return meta.durationSec;
}

function previewArgs(input: {
  sourcePath: string;
  out: string;
  start: string;
  length: string;
  hasAudio: boolean;
  seek: "input" | "output";
  preset: string;
  crf: string;
  vf: string;
  profile?: string;
  level?: string;
  fps?: number;
}): string[] {
  const threads = String(cpuThreads());
  const args = ["-hide_banner", "-nostdin", "-y", "-threads", threads];
  if (input.seek === "input") {
    args.push("-ss", input.start, "-i", input.sourcePath, "-t", input.length);
  } else {
    args.push("-i", input.sourcePath, "-ss", input.start, "-t", input.length);
  }
  args.push("-map", "0:v:0", "-sn");
  if (input.hasAudio) {
    args.push(
      "-map",
      "0:a:0",
      "-c:a",
      "aac",
      "-ac",
      "2",
      "-ar",
      "44100",
      "-b:a",
      "128k",
      "-af",
      "aresample=async=1",
    );
  }
  if (input.fps && input.fps > 0) args.push("-r", String(input.fps));
  args.push("-vf", input.vf, "-c:v", "libx264");
  if (input.profile) args.push("-profile:v", input.profile);
  if (input.level) args.push("-level", input.level);
  args.push(
    "-preset",
    input.preset,
    "-pix_fmt",
    "yuv420p",
    "-crf",
    input.crf,
    "-movflags",
    "+faststart",
    "-avoid_negative_ts",
    "make_zero",
    "-max_muxing_queue_size",
    "1024",
    input.out,
  );
  return args;
}

function isEvenPositive(value: number) {
  return Number.isFinite(value) && value >= 2 && value % 2 === 0;
}

async function runPreviewAttempts(bin: string, out: string, attempts: string[][], requireAudio: boolean) {
  const logs: FfmpegAttemptLog[] = [];
  let lastError: Error | null = null;
  for (const args of attempts) {
    await fs.promises.rm(out, { force: true }).catch(() => {});
    try {
      const result = await run(bin, args);
      logs.push(result.log);
      const stat = await fs.promises.stat(out).catch(() => null);
      if (!stat || stat.size < 32) {
        lastError = new Error("FFmpeg produced an empty preview.");
        continue;
      }
      const probed = await probeVideo(out);
      if (!isEvenPositive(probed.width) || !isEvenPositive(probed.height)) {
        lastError = new Error(
          `Preview dimensions are invalid for H.264 yuv420p (${probed.width}x${probed.height}).`,
        );
        continue;
      }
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
      if (error instanceof FfmpegError) logs.push(...error.logs);
      lastError = error instanceof Error ? error : new Error("FFmpeg failed.");
    }
  }
  throw new FfmpegError(lastError?.message || "FFmpeg failed.", logs);
}

export async function generatePreview(input: {
  sourcePath: string;
  startSec: number;
  durationSec: number;
}): Promise<{ path: string; durationSec: number; hasAudio: boolean; width: number; height: number }> {
  const out = path.join(os.tmpdir(), `mc-preview-${crypto.randomUUID()}.mp4`);
  const start = String(Math.max(0, input.startSec));
  const length = String(Math.max(1, input.durationSec));
  const bin = ffmpegBin();
  const source = await probeVideo(input.sourcePath);
  const displayW = source.displayWidth || source.width;
  const displayH = source.displayHeight || source.height;
  const sizes = [fitPreviewSize(displayW, displayH, 1280), fitPreviewSize(displayW, displayH, 720)].filter(
    (size, index, list) =>
      isEvenPositive(size.width) &&
      isEvenPositive(size.height) &&
      list.findIndex((item) => item.width === size.width && item.height === size.height) === index,
  );
  if (!sizes.length) {
    throw new Error(`Refusing to encode preview at invalid size ${displayW}x${displayH}.`);
  }
  const hasAudio = source.hasAudio;
  const fps = source.fps > 31 ? 30 : undefined;
  const attempts: string[][] = [];
  for (const size of sizes) {
    const vf = previewScaleFilter(size.width, size.height);
    const shared = {
      sourcePath: input.sourcePath,
      out,
      start,
      length,
      hasAudio,
      vf,
      fps,
    };
    attempts.push(
      previewArgs({ ...shared, seek: "output", preset: "ultrafast", crf: "26" }),
      previewArgs({ ...shared, seek: "input", preset: "ultrafast", crf: "26" }),
      previewArgs({
        ...shared,
        seek: "output",
        preset: "veryfast",
        crf: "23",
        profile: "baseline",
        level: size.width * size.height <= 1280 * 720 ? "3.1" : "4.0",
      }),
    );
  }
  const probed = await runPreviewAttempts(bin, out, attempts, hasAudio);
  return {
    path: out,
    durationSec: Math.max(1, Math.round(probed.durationSec)),
    hasAudio: probed.hasAudio,
    width: probed.width,
    height: probed.height,
  };
}

function clampSeek(atSec: number, durationSec: number) {
  const requested = Number.isFinite(atSec) ? Math.max(0, atSec) : 0;
  if (!(durationSec > 0.2)) return requested;
  return Math.min(requested, Math.max(durationSec - 0.2, 0));
}

async function assertImageFile(file: string) {
  const body = await fs.promises.readFile(file);
  if (!sniffImageMime(body)) {
    await fs.promises.rm(file, { force: true }).catch(() => {});
    throw new Error("Thumbnail encoder produced a file that is not a readable image.");
  }
  return file;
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
  const scale = "scale=720:720:force_original_aspect_ratio=decrease,setsar=1";
  const attempts = [
    [
      "-hide_banner",
      "-nostdin",
      "-y",
      "-threads",
      "1",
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
      `${scale},format=yuvj420p`,
      out,
    ],
    [
      "-hide_banner",
      "-nostdin",
      "-y",
      "-ss",
      start,
      "-i",
      input.sourcePath,
      "-an",
      "-frames:v",
      "1",
      "-f",
      "mjpeg",
      "-q:v",
      "3",
      "-vf",
      scale,
      out,
    ],
    [
      "-hide_banner",
      "-nostdin",
      "-y",
      "-i",
      input.sourcePath,
      "-ss",
      start,
      "-an",
      "-frames:v",
      "1",
      "-f",
      "image2",
      "-q:v",
      "4",
      out,
    ],
  ];
  let lastError: Error | null = null;
  for (const args of attempts) {
    await fs.promises.rm(out, { force: true }).catch(() => {});
    try {
      await run(bin, args, 60_000);
      return await assertImageFile(out);
    } catch (error) {
      lastError = error instanceof Error ? error : new Error("Thumbnail generation failed.");
    }
  }
  throw lastError || new Error("Thumbnail generation failed.");
}

async function frameLooksBlank(file: string) {
  const stat = await fs.promises.stat(file).catch(() => null);
  if (!stat || stat.size < 4000) return true;
  const body = await fs.promises.readFile(file);
  return !sniffImageMime(body);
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
  const span = Math.max(
    input.durationSec && input.durationSec > 0 ? input.durationSec : Math.max(durationSec - start, 0.4),
    0.4,
  );
  const generated = await generateThumbnailOptions({
    sourcePath: input.sourcePath,
    startSec: start,
    durationSec: span,
    count: 4,
  });
  const best = pickDefaultThumbnail(generated);
  await Promise.all(generated.filter((item) => item.path !== best.path).map((item) => removeTemp(item.path)));
  return best;
}

export async function writeTempFile(buffer: Buffer, ext: string): Promise<string> {
  const file = path.join(os.tmpdir(), `mc-upload-${crypto.randomUUID()}${ext}`);
  await fs.promises.writeFile(file, buffer);
  return file;
}

export async function removeTemp(file: string) {
  await fs.promises.rm(file, { force: true });
}
