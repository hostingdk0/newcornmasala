"use client";

function seekTo(video: HTMLVideoElement, time: number) {
  return new Promise<void>((resolve, reject) => {
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("Could not seek video."));
    };
    const cleanup = () => {
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
    };
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("error", onError);
    try {
      video.currentTime = Math.max(0, time);
    } catch (error) {
      cleanup();
      reject(error instanceof Error ? error : new Error("Could not seek video."));
    }
  });
}

function captureFrame(video: HTMLVideoElement) {
  const width = video.videoWidth || 16;
  const height = video.videoHeight || 9;
  const max = 1280;
  const scale = Math.min(1, max / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(2, Math.round((width * scale) / 2) * 2);
  canvas.height = Math.max(2, Math.round((height * scale) / 2) * 2);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not capture thumbnail.");
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let lum = 0;
  const step = 32 * 4;
  let count = 0;
  for (let i = 0; i < pixels.length; i += step) {
    lum += 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
    count += 1;
  }
  const score = lum / Math.max(count, 1);
  return { canvas, score };
}

function canvasToBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Could not encode thumbnail."));
      },
      "image/jpeg",
      0.86,
    );
  });
}

export async function extractNonBlackThumbnail(
  source: File | string,
  startSec: number,
  durationSec: number,
): Promise<{ blob: Blob; objectUrl: string; atSec: number }> {
  const ownedUrl = typeof source === "string" ? null : URL.createObjectURL(source);
  const url = ownedUrl || (source as string);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.crossOrigin = "anonymous";

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error("Could not read video for thumbnail."));
      video.src = url;
      video.load();
    });
    const mediaDuration = Number.isFinite(video.duration) ? video.duration : 0;
    const start = Math.max(0, startSec);
    const span = Math.max(
      durationSec > 0 ? durationSec : 4,
      0.4,
    );
    const end = mediaDuration > 0 ? Math.min(start + span, Math.max(mediaDuration - 0.05, 0)) : start + span;
    const samples = [0.22, 0.45, 0.12, 0.7]
      .map((ratio) => start + (end - start) * ratio)
      .map((time) => (mediaDuration > 0 ? Math.min(time, Math.max(mediaDuration - 0.08, 0)) : time));

    let best: { blob: Blob; score: number; atSec: number } | null = null;
    for (const atSec of samples) {
      await seekTo(video, atSec);
      const { canvas, score } = captureFrame(video);
      if (score < 10) continue;
      const blob = await canvasToBlob(canvas);
      if (!best || score > best.score) best = { blob, score, atSec };
      if (score > 18) break;
    }
    if (!best) {
      await seekTo(video, Math.min(start + 0.4, end));
      const { canvas } = captureFrame(video);
      best = { blob: await canvasToBlob(canvas), score: 0, atSec: start + 0.4 };
    }
    return { blob: best.blob, objectUrl: URL.createObjectURL(best.blob), atSec: best.atSec };
  } finally {
    video.removeAttribute("src");
    video.load();
    if (ownedUrl) URL.revokeObjectURL(ownedUrl);
  }
}
