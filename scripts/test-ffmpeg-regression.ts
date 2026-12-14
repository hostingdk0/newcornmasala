/**
 * Regression tests for the MasalaCorn preview/thumbnail encoder.
 * Reproduces the 1440p libx264 level-limit failure and asserts the corrected pipeline.
 */
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import ffmpegStatic from "ffmpeg-static";

process.env.AUTH_SECRET ||= "regression-auth-secret-regression-auth";
process.env.MEDIA_SIGNING_SECRET ||= "regression-media-signing-secret-xx";
process.env.PAYMENT_WEBHOOK_SECRET ||= "regression-payment-webhook-secret";
process.env.FFMPEG_PATH ||= "ffmpeg";
process.env.FFPROBE_PATH ||= "ffprobe";

type Result = { name: string; ok: boolean; detail: string };

async function main() {
  const {
    LEGACY_UNSAFE_SCALE_FILTER,
    PREVIEW_SCALE_FILTER,
    ffmpegVersion,
    fitPreviewSize,
    previewScaleFilter,
    generatePreview,
    generateThumbnail,
    generateThumbnailOptions,
    probeVideo,
  } = await import("../src/lib/ffmpeg");

  const results: Result[] = [];
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "mc-ffmpeg-reg-"));
  const ffmpegBin = ffmpegStatic || "ffmpeg";

  function evenPositive(value: number) {
  return Number.isFinite(value) && value >= 2 && value % 2 === 0;
}

  function record(name: string, ok: boolean, detail: string) {
  results.push({ name, ok, detail });
  const mark = ok ? "PASS" : "FAIL";
  console.log(`${mark}  ${name}${detail ? ` — ${detail}` : ""}`);
}

  function runFfmpeg(args: string[], timeoutMs = 120_000): Promise<{ code: number | null; stderr: string; stdout: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegBin, args, { windowsHide: true });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stderr, stdout });
    });
  });
}

  async function makeSource(name: string, args: string[]) {
  const out = path.join(tmpRoot, name);
  const result = await runFfmpeg(["-hide_banner", "-nostdin", "-y", ...args, out]);
  if (result.code !== 0) {
    throw new Error(`Could not create ${name}: ${result.stderr.slice(-1500)}`);
  }
  return out;
}

  function assertFit(label: string, width: number, height: number, expectedW: number, expectedH: number) {
  const fitted = fitPreviewSize(width, height);
  const ok =
    fitted.width === expectedW &&
    fitted.height === expectedH &&
    evenPositive(fitted.width) &&
    evenPositive(fitted.height) &&
    fitted.width <= 1280 &&
    fitted.height <= 1280 &&
    fitted.scale <= 1;
  record(`fitPreviewSize ${label}`, ok, `${width}x${height} → ${fitted.width}x${fitted.height}`);
}

try {
  const version = await ffmpegVersion();
  record("ffmpeg available", version !== "unavailable", version);

  assertFit("1440p vertical", 1440, 2560, 720, 1280);
  assertFit("1080p vertical", 1080, 1920, 720, 1280);
  assertFit("1080p horizontal", 1920, 1080, 1280, 720);
  assertFit("4K horizontal", 3840, 2160, 1280, 720);
  assertFit("4K vertical", 2160, 3840, 720, 1280);
  assertFit("already small", 640, 360, 640, 360);
  const odd = fitPreviewSize(1919, 1079);
  record(
    "fitPreviewSize odd source",
    evenPositive(odd.width) && evenPositive(odd.height) && odd.width <= 1280 && odd.height <= 1280,
    `1919x1079 → ${odd.width}x${odd.height}`,
  );

  const portrait1440 = await makeSource("bbm-meta-ad-final-1440p.mp4", [
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=1440x2560:rate=24:duration=3",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=440:duration=3",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-shortest",
  ]);
  const probed1440 = await probeVideo(portrait1440);
  record(
    "ffprobe 1440p fixture",
    probed1440.width === 1440 && probed1440.height === 2560 && probed1440.hasAudio,
    `coded ${probed1440.width}x${probed1440.height} codec=${probed1440.videoCodec} pix=${probed1440.pixFmt} fps=${probed1440.fps.toFixed(2)} rotate=${probed1440.rotation} audio=${probed1440.audioCodec}`,
  );

  const legacyOut = path.join(tmpRoot, "legacy-3.1.mp4");
  const legacy = await runFfmpeg([
    "-hide_banner",
    "-nostdin",
    "-y",
    "-ss",
    "0",
    "-i",
    portrait1440,
    "-t",
    "2",
    "-map",
    "0:v:0",
    "-an",
    "-vf",
    `${LEGACY_UNSAFE_SCALE_FILTER},format=yuv420p`,
    "-c:v",
    "libx264",
    "-profile:v",
    "baseline",
    "-level",
    "3.1",
    "-preset",
    "ultrafast",
    "-pix_fmt",
    "yuv420p",
    legacyOut,
  ]);
  const legacyLimit =
    /level limit|frame MB size|Could not open encoder|Invalid argument|Conversion failed|Nothing was written/i.test(
      legacy.stderr,
    );
  const legacyStat = await fs.stat(legacyOut).catch(() => null);
  const legacyProbe = legacyStat && legacyStat.size > 32 ? await probeVideo(legacyOut).catch(() => null) : null;
  const legacyOversize = Boolean(
    legacyProbe && legacyProbe.width * legacyProbe.height > 1280 * 720,
  );
  record(
    "legacy 1440p + min(1280,iw):-2 + baseline 3.1 is unsafe",
    legacy.code !== 0 || legacyLimit || legacyOversize,
    `exit ${legacy.code} bytes=${legacyStat?.size || 0} size=${legacyProbe ? `${legacyProbe.width}x${legacyProbe.height}` : "none"}\n${legacy.stderr
      .split(/\r?\n/)
      .filter((line) => /level limit|MB size|encoder|error|failed|Invalid|height|width|EOF/i.test(line))
      .join("\n")
      .slice(0, 2500)}`,
  );

  const fixed = await generatePreview({ sourcePath: portrait1440, startSec: 0, durationSec: 2 });
  record(
    "corrected 1440p preview",
    fixed.width === 720 &&
      fixed.height === 1280 &&
      evenPositive(fixed.width) &&
      evenPositive(fixed.height) &&
      fixed.hasAudio,
    `output ${fixed.width}x${fixed.height} audio=${fixed.hasAudio} duration=${fixed.durationSec}s filter=${previewScaleFilter(720, 1280)} expected=${PREVIEW_SCALE_FILTER}`,
  );
  const fixedProbe = await probeVideo(fixed.path);
  record(
    "preview audio preserved",
    fixedProbe.hasAudio && fixedProbe.audioCodec === "aac" && fixedProbe.videoCodec === "h264" && fixedProbe.pixFmt === "yuv420p",
    `codec=${fixedProbe.videoCodec}/${fixedProbe.audioCodec} pix=${fixedProbe.pixFmt}`,
  );
  await fs.rm(fixed.path, { force: true });

  const vertical = await makeSource("vertical.mp4", [
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=1080x1920:rate=30:duration=2",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=330:duration=2",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-shortest",
  ]);
  const verticalPreview = await generatePreview({ sourcePath: vertical, startSec: 0, durationSec: 1 });
  record(
    "vertical preview",
    verticalPreview.width === 720 && verticalPreview.height === 1280 && verticalPreview.hasAudio,
    `${verticalPreview.width}x${verticalPreview.height}`,
  );
  await fs.rm(verticalPreview.path, { force: true });

  const horizontal = await makeSource("horizontal.mp4", [
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=1920x1080:rate=30:duration=2",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=220:duration=2",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-shortest",
  ]);
  const horizontalPreview = await generatePreview({ sourcePath: horizontal, startSec: 0, durationSec: 1 });
  record(
    "horizontal preview",
    horizontalPreview.width === 1280 && horizontalPreview.height === 720 && horizontalPreview.hasAudio,
    `${horizontalPreview.width}x${horizontalPreview.height}`,
  );
  await fs.rm(horizontalPreview.path, { force: true });

  const oddSrc = await makeSource("odd.mp4", [
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=1281x721:rate=24:duration=2",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
  ]);
  const oddPreview = await generatePreview({ sourcePath: oddSrc, startSec: 0, durationSec: 1 });
  record(
    "odd-dimension preview is even",
    evenPositive(oddPreview.width) && evenPositive(oddPreview.height) && !oddPreview.hasAudio,
    `${oddPreview.width}x${oddPreview.height}`,
  );
  await fs.rm(oddPreview.path, { force: true });

  const fourK = await makeSource("fourk.mp4", [
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=3840x2160:rate=24:duration=2",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=500:duration=2",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-shortest",
  ]);
  const fourKPreview = await generatePreview({ sourcePath: fourK, startSec: 0, durationSec: 1 });
  record(
    "4K preview downscales",
    fourKPreview.width === 1280 && fourKPreview.height === 720 && fourKPreview.hasAudio,
    `${fourKPreview.width}x${fourKPreview.height}`,
  );
  await fs.rm(fourKPreview.path, { force: true });

  const silent = await makeSource("silent.mp4", [
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=1280x720:rate=24:duration=2",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
  ]);
  const silentPreview = await generatePreview({ sourcePath: silent, startSec: 0, durationSec: 1 });
  record(
    "silent source stays silent",
    !silentPreview.hasAudio && silentPreview.width === 1280 && silentPreview.height === 720,
    `audio=${silentPreview.hasAudio}`,
  );
  await fs.rm(silentPreview.path, { force: true });

  const rotated = await makeSource("rotated.mp4", [
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=1920x1080:rate=24:duration=2",
    "-metadata:s:v",
    "rotate=90",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
  ]);
  const rotatedProbe = await probeVideo(rotated);
  const rotatedPreview = await generatePreview({ sourcePath: rotated, startSec: 0, durationSec: 1 });
  record(
    "rotation metadata handled",
    evenPositive(rotatedPreview.width) &&
      evenPositive(rotatedPreview.height) &&
      rotatedPreview.width <= 1280 &&
      rotatedPreview.height <= 1280,
    `probe rotate=${rotatedProbe.rotation} display=${rotatedProbe.displayWidth}x${rotatedProbe.displayHeight} preview=${rotatedPreview.width}x${rotatedPreview.height}`,
  );
  await fs.rm(rotatedPreview.path, { force: true });

  const mov = await makeSource("iphone.mov", [
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=1920x1080:rate=30:duration=2",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=600:duration=2",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-f",
    "mov",
    "-shortest",
  ]);
  const movPreview = await generatePreview({ sourcePath: mov, startSec: 0, durationSec: 1 });
  record(
    "iPhone MOV preview",
    movPreview.hasAudio && evenPositive(movPreview.width) && evenPositive(movPreview.height),
    `${movPreview.width}x${movPreview.height} audio=${movPreview.hasAudio}`,
  );
  await fs.rm(movPreview.path, { force: true });

  let hevcOk = false;
  let hevcDetail = "libx265 not available in this FFmpeg build";
  try {
    const hevc = await makeSource("hevc.mp4", [
      "-f",
      "lavfi",
      "-i",
      "testsrc2=size=1920x1080:rate=24:duration=2",
      "-c:v",
      "libx265",
      "-pix_fmt",
      "yuv420p",
      "-tag:v",
      "hvc1",
    ]);
    const hevcPreview = await generatePreview({ sourcePath: hevc, startSec: 0, durationSec: 1 });
    hevcOk = evenPositive(hevcPreview.width) && evenPositive(hevcPreview.height);
    hevcDetail = `${hevcPreview.width}x${hevcPreview.height}`;
    await fs.rm(hevcPreview.path, { force: true });
  } catch (error) {
    hevcDetail = error instanceof Error ? error.message.slice(0, 300) : hevcDetail;
  }
  record("HEVC source preview", hevcOk || /not found|unknown encoder|Disabled feature/i.test(hevcDetail), hevcDetail);

  const thumbPath = await generateThumbnail({ sourcePath: portrait1440, atSec: 0.4, durationSec: 3 });
  const thumbBody = await fs.readFile(thumbPath);
  record(
    "thumbnail is a JPEG",
    thumbBody[0] === 0xff && thumbBody[1] === 0xd8 && thumbBody.length > 4000,
    `${thumbBody.length} bytes`,
  );
  await fs.rm(thumbPath, { force: true });

  const options = await generateThumbnailOptions({
    sourcePath: portrait1440,
    startSec: 0,
    durationSec: 2,
    count: 4,
  });
  const validOptions = [];
  for (const item of options) {
    const body = await fs.readFile(item.path);
    if (body[0] === 0xff && body[1] === 0xd8) validOptions.push(item);
    await fs.rm(item.path, { force: true });
  }
  record("thumbnail options are real images", validOptions.length >= 3, `${validOptions.length} valid JPEGs`);

  const first = await generatePreview({ sourcePath: portrait1440, startSec: 0, durationSec: 1 });
  const second = await generatePreview({ sourcePath: horizontal, startSec: 0, durationSec: 1 });
  record(
    "consecutive encodes",
    first.hasAudio && second.hasAudio && evenPositive(first.width) && evenPositive(second.width),
    `${first.width}x${first.height} then ${second.width}x${second.height}`,
  );
  await fs.rm(first.path, { force: true });
  await fs.rm(second.path, { force: true });
} catch (error) {
  record("suite crashed", false, error instanceof Error ? error.stack || error.message : String(error));
} finally {
  await fs.rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
}

const failed = results.filter((item) => !item.ok);
console.log("");
console.log(`${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) {
    console.error("Failed checks:");
    for (const item of failed) console.error(`- ${item.name}: ${item.detail}`);
    process.exit(1);
  }
}

void main();
