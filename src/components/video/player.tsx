"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Lock, Maximize, Play, Volume2, VolumeX, X } from "lucide-react";
import { formatDuration, formatInrFromPaise } from "@/lib/utils";
import { ModalPortal } from "@/components/ui/portal";

type PlayerMode =
  | "loading"
  | "ready"
  | "playing"
  | "paused"
  | "ended"
  | "unavailable"
  | "unlocked";

type Props = {
  previewUrl: string | null;
  fullUrl: string | null;
  posterUrl: string | null;
  unlocked: boolean;
  durationSec: number;
  previewStartSec?: number;
  previewDurationSec?: number;
  pricePaise: number;
  processing?: boolean;
  width?: number;
  height?: number;
  onPreviewPlay?: () => void;
  onUnlock?: () => void;
  onUnlockDismiss?: () => void;
  overlayOpen?: boolean;
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function pct(part: number, whole: number) {
  if (whole <= 0) return 0;
  return clamp((part / whole) * 100, 0, 100);
}

function finiteDuration(value: number | undefined) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}

function applyInlinePlayback(video: HTMLVideoElement) {
  video.playsInline = true;
  video.setAttribute("playsinline", "true");
  video.setAttribute("webkit-playsinline", "true");
  video.controls = false;
  video.disablePictureInPicture = true;
}

const chromeLayerStyle = {
  transform: "translateZ(0)",
  WebkitTransform: "translateZ(0)",
} as const;

export function VideoPlayer({
  previewUrl,
  fullUrl,
  posterUrl,
  unlocked,
  durationSec,
  previewStartSec = 0,
  previewDurationSec = 0,
  pricePaise,
  processing = false,
  width = 0,
  height = 0,
  onPreviewPlay,
  onUnlock,
  onUnlockDismiss,
  overlayOpen = false,
}: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const src = unlocked ? fullUrl : previewUrl;
  const [mode, setMode] = useState<PlayerMode>(
    unlocked ? "unlocked" : src || processing ? "loading" : "unavailable",
  );
  const [showUnlock, setShowUnlock] = useState(false);
  const [atLimit, setAtLimit] = useState(false);
  const [current, setCurrent] = useState(0);
  const [mediaDuration, setMediaDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [paused, setPaused] = useState(true);
  const [portrait, setPortrait] = useState(height > width && width > 0);
  const [aspect, setAspect] = useState(width && height ? `${width} / ${height}` : "16 / 9");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [playbackStarted, setPlaybackStarted] = useState(false);
  const [playRequested, setPlayRequested] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const tracked = useRef(false);
  const dragging = useRef(false);
  const lockedOut = useRef(false);
  const showUnlockRef = useRef(false);
  const atLimitRef = useRef(false);
  const playRequestedRef = useRef(false);

  function applyMetadata(video: HTMLVideoElement) {
    setMediaDuration(finiteDuration(video.duration));
    const nextWidth = video.videoWidth || 0;
    const nextHeight = video.videoHeight || 0;
    if (nextWidth && nextHeight) {
      setPortrait(nextHeight > nextWidth);
      setAspect(`${nextWidth} / ${nextHeight}`);
    }
  }

  useEffect(() => {
    tracked.current = false;
    lockedOut.current = false;
    atLimitRef.current = false;
    showUnlockRef.current = false;
    playRequestedRef.current = false;
    setCurrent(0);
    setShowUnlock(false);
    setAtLimit(false);
    setPaused(true);
    setPlaybackStarted(false);
    setPlayRequested(false);
    setWaiting(false);
    setPortrait(height > width && width > 0);
    setAspect(width && height ? `${width} / ${height}` : "16 / 9");
    setLoadError(null);
    if (unlocked) {
      setMode("unlocked");
      return;
    }
    if (!src) {
      setMediaDuration(0);
      setMode(processing ? "loading" : "unavailable");
      return;
    }
    const video = videoRef.current;
    if (!video) {
      setMediaDuration(0);
      setMode("loading");
      return;
    }
    applyInlinePlayback(video);
    const onMeta = () => {
      applyMetadata(video);
      setMode((prev) => (prev === "playing" || playRequestedRef.current ? prev : "ready"));
    };
    video.addEventListener("loadedmetadata", onMeta);
    if (video.readyState >= 1) onMeta();
    else {
      setMediaDuration(0);
      setMode("loading");
    }
    return () => video.removeEventListener("loadedmetadata", onMeta);
  }, [unlocked, src, processing, width, height]);

  useEffect(() => {
    const video = videoRef.current;
    if (video) applyInlinePlayback(video);
  }, [src]);

  useEffect(() => {
    if (!overlayOpen) return;
    videoRef.current?.pause();
    playRequestedRef.current = false;
    showUnlockRef.current = false;
    setShowUnlock(false);
    setPlayRequested(false);
    setPaused(true);
  }, [overlayOpen]);

  const previewLen = mediaDuration > 0 ? mediaDuration : Math.max(0, previewDurationSec);
  const previewStart = unlocked ? 0 : Math.max(0, previewStartSec);
  const fullDuration = unlocked
    ? durationSec > 0
      ? durationSec
      : mediaDuration
    : Math.max(durationSec, previewStart + previewLen);
  const previewEnd = unlocked ? fullDuration : Math.min(previewStart + previewLen, fullDuration);
  const timelineCurrent = unlocked ? current : clamp(previewStart + current, 0, previewEnd);
  const playedPct = pct(timelineCurrent, fullDuration);
  const previewStartPct = pct(previewStart, fullDuration);
  const previewWidthPct = pct(previewEnd - previewStart, fullDuration);
  const remainingPreviewPct = pct(Math.max(0, previewEnd - timelineCurrent), fullDuration);
  const lockedStartPct = pct(previewEnd, fullDuration);
  const lockedWidthPct = pct(Math.max(0, fullDuration - previewEnd), fullDuration);
  const lockedBeforePct = previewStartPct;
  const lockCenterPct =
    lockedWidthPct >= lockedBeforePct
      ? lockedStartPct + lockedWidthPct / 2
      : lockedBeforePct / 2;
  const showLock = !unlocked && fullDuration > previewEnd + 0.05;
  const showPlayOverlay =
    Boolean(src) &&
    paused &&
    !playRequested &&
    !showUnlock &&
    !atLimit &&
    mode !== "unavailable";
  const showPoster = Boolean(posterUrl) && !playbackStarted;
  const showBuffering =
    Boolean(src) &&
    !showUnlock &&
    mode !== "unavailable" &&
    (playRequested || waiting || (mode === "loading" && !posterUrl && !showPlayOverlay));
  const [aspectW, aspectH] = aspect.split("/").map((part) => Number(part.trim()));
  const framePortrait = Number.isFinite(aspectW) && Number.isFinite(aspectH) ? aspectH > aspectW : portrait;
  const frameStyle = {
    aspectRatio: aspect,
    width: framePortrait
      ? `min(100%, calc(min(80dvh, 720px) * ${Number.isFinite(aspectW) ? aspectW : 9} / ${Number.isFinite(aspectH) ? aspectH : 16}))`
      : "100%",
    maxWidth: "100%",
  } as const;

  function markPlayRequest() {
    playRequestedRef.current = true;
    setPlayRequested(true);
    setWaiting(true);
    setPaused(false);
    setMode("playing");
  }

  function clearPlayRequest() {
    playRequestedRef.current = false;
    setPlayRequested(false);
  }

  function startPlayback(video: HTMLVideoElement) {
    applyInlinePlayback(video);
    if (!muted) video.muted = false;
    video.volume = volume;
    const play = video.play();
    markPlayRequest();
    if (play && typeof play.catch === "function") {
      play.catch((error: unknown) => {
        clearPlayRequest();
        setPaused(true);
        setWaiting(false);
        const message = error instanceof Error ? error.message : "Playback failed";
        if (/NotAllowedError|interact/i.test(String(message))) {
          setMode("paused");
          return;
        }
        setLoadError(message);
        setMode("unavailable");
      });
    }
  }

  function openUnlock() {
    if (unlocked) return;
    if (showUnlockRef.current) return;
    const video = videoRef.current;
    clearPlayRequest();
    video?.pause();
    const duration = finiteDuration(video?.duration);
    if (video && duration > 0) {
      const end = Math.max(duration - 0.04, 0);
      if (video.currentTime < end) video.currentTime = end;
      setCurrent(video.currentTime);
    }
    lockedOut.current = true;
    atLimitRef.current = true;
    showUnlockRef.current = true;
    setAtLimit(true);
    setPaused(true);
    setWaiting(false);
    setMode("ended");
    setShowUnlock(true);
  }

  function closeUnlock() {
    showUnlockRef.current = false;
    setShowUnlock(false);
    lockedOut.current = true;
    atLimitRef.current = true;
    setAtLimit(true);
    clearPlayRequest();
    videoRef.current?.pause();
    setPaused(true);
    setWaiting(false);
  }

  function resumePreview(mediaTime: number, play: boolean, dismissUnlock = false) {
    const video = videoRef.current;
    if (!video) return;
    if (dismissUnlock || lockedOut.current) {
      lockedOut.current = false;
      atLimitRef.current = false;
      showUnlockRef.current = false;
      setAtLimit(false);
      setShowUnlock(false);
      onUnlockDismiss?.();
    }
    video.currentTime = clamp(mediaTime, 0, previewLen || finiteDuration(video.duration));
    setCurrent(video.currentTime);
    if (play) startPlayback(video);
  }

  function replayPreview() {
    if (!previewUrl || unlocked) return;
    resumePreview(0, true);
  }

  function applyTimelineSeek(ratio: number, fromUserDrag: boolean) {
    const video = videoRef.current;
    if (!video || !src || fullDuration <= 0) return;
    const targetFull = clamp(ratio, 0, 1) * fullDuration;

    if (unlocked) {
      video.currentTime = clamp(targetFull, 0, finiteDuration(video.duration) || fullDuration);
      setCurrent(video.currentTime);
      return;
    }

    if (targetFull < previewStart - 0.04 || targetFull > previewEnd + 0.04) {
      video.currentTime = previewLen > 0 ? Math.max(previewLen - 0.05, 0) : video.currentTime;
      setCurrent(video.currentTime);
      video.pause();
      openUnlock();
      return;
    }

    const mediaTime = targetFull - previewStart;
    const wasLockedOut = lockedOut.current;
    resumePreview(mediaTime, wasLockedOut ? fromUserDrag : !video.paused, wasLockedOut);
  }

  function ratioFromClientX(clientX: number) {
    const rect = barRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    return clamp((clientX - rect.left) / rect.width, 0, 1);
  }

  function onBarPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!src) return;
    event.preventDefault();
    dragging.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    applyTimelineSeek(ratioFromClientX(event.clientX), true);
  }

  function onBarPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!dragging.current) return;
    applyTimelineSeek(ratioFromClientX(event.clientX), true);
  }

  function onBarPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    if (!dragging.current) return;
    dragging.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function togglePlay() {
    const video = videoRef.current;
    if (!video || !src) return;
    if (!unlocked && (atLimitRef.current || mode === "ended")) {
      openUnlock();
      return;
    }
    if (video.paused) {
      if (!unlocked && lockedOut.current) {
        resumePreview(video.currentTime, true);
        return;
      }
      startPlayback(video);
      return;
    }
    clearPlayRequest();
    video.pause();
  }

  function onPlayButtonClick(event: React.MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    togglePlay();
  }

  function onVideoClick() {
    if (showPlayOverlay || showUnlock) return;
    togglePlay();
  }

  function toggleMute() {
    const video = videoRef.current;
    if (!video) return;
    const next = !video.muted;
    video.muted = next;
    setMuted(next);
    if (!next && video.volume === 0) {
      video.volume = volume || 1;
      setVolume(video.volume);
    }
  }

  function changeVolume(next: number) {
    const video = videoRef.current;
    const value = clamp(next, 0, 1);
    setVolume(value);
    if (!video) return;
    video.volume = value;
    if (value === 0) {
      video.muted = true;
      setMuted(true);
      return;
    }
    if (video.muted) {
      video.muted = false;
      setMuted(false);
    }
  }

  function toggleFullscreen() {
    const video = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (video?.webkitEnterFullscreen && !document.fullscreenEnabled) {
      video.webkitEnterFullscreen();
      return;
    }
    const node = shellRef.current;
    if (!node) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
      return;
    }
    node.requestFullscreen().catch(() => {
      video?.webkitEnterFullscreen?.();
    });
  }

  function retryLoad() {
    const video = videoRef.current;
    if (!src) return;
    setLoadError(null);
    setMode("loading");
    setWaiting(true);
    clearPlayRequest();
    setPaused(true);
    setPlaybackStarted(false);
    if (video) {
      applyInlinePlayback(video);
      video.load();
    }
  }

  return (
    <div ref={shellRef} className="w-full max-w-full overflow-hidden">
      <div
        className="relative mx-auto overflow-hidden rounded-[12px] bg-[#1C1C20]"
        style={{ ...frameStyle, isolation: "isolate" }}
      >
        <video
          ref={videoRef}
          key={src || "empty"}
          src={src || undefined}
          className="absolute inset-0 z-0 h-full w-full bg-[#1C1C20] object-contain"
          style={{
            visibility: playbackStarted ? "visible" : "hidden",
            pointerEvents: playbackStarted && !showPlayOverlay ? "auto" : "none",
          }}
          poster={posterUrl || undefined}
          playsInline
          preload="metadata"
          controls={false}
          disablePictureInPicture
          {...{ "webkit-playsinline": "true", "x-webkit-airplay": "allow" }}
          onClick={onVideoClick}
          onLoadedMetadata={() => {
            const video = videoRef.current;
            if (video) applyInlinePlayback(video);
            setMediaDuration(finiteDuration(video?.duration));
            const nextWidth = video?.videoWidth || 0;
            const nextHeight = video?.videoHeight || 0;
            if (nextWidth && nextHeight) {
              setPortrait(nextHeight > nextWidth);
              setAspect(`${nextWidth} / ${nextHeight}`);
            }
            if (!unlocked) {
              setMode((prev) => (prev === "playing" || playRequestedRef.current ? prev : "ready"));
            }
          }}
          onCanPlay={() => {
            if (playRequestedRef.current) return;
            if (!unlocked) {
              setMode((prev) =>
                prev === "playing" || prev === "ended" || prev === "paused" ? prev : "ready",
              );
            }
          }}
          onWaiting={() => setWaiting(true)}
          onSeeking={() => setWaiting(true)}
          onSeeked={() => setWaiting(false)}
          onPlaying={() => {
            setWaiting(false);
            clearPlayRequest();
          }}
          onPlay={() => {
            const video = videoRef.current;
            if (video && !muted) video.muted = false;
            clearPlayRequest();
            setPlaybackStarted(true);
            setPaused(false);
            setWaiting(false);
            setMode(unlocked ? "unlocked" : "playing");
            if (!unlocked && !tracked.current) {
              tracked.current = true;
              onPreviewPlay?.();
            }
          }}
          onPause={() => {
            if (playRequestedRef.current && !videoRef.current?.ended) return;
            clearPlayRequest();
            setPaused(true);
            setWaiting(false);
            if (mode === "ended") return;
            setMode(unlocked ? "unlocked" : "paused");
          }}
          onTimeUpdate={() => {
            if (dragging.current) return;
            const video = videoRef.current;
            const t = video?.currentTime || 0;
            setCurrent(t);
            if (unlocked || atLimitRef.current || showUnlockRef.current) return;
            const duration = finiteDuration(video?.duration);
            const limit = duration > 0 ? duration : Number(previewLen) || 0;
            if (limit > 0 && t >= Math.max(limit - 0.15, 0)) openUnlock();
          }}
          onEnded={() => {
            clearPlayRequest();
            setPaused(true);
            setWaiting(false);
            setMode("ended");
            setCurrent(videoRef.current?.duration || current);
            if (!unlocked) openUnlock();
          }}
          onError={() => {
            const mediaError = videoRef.current?.error;
            const detail =
              mediaError?.message ||
              (mediaError?.code === 4
                ? "This preview is not in a format this browser can play."
                : mediaError?.code === 3
                  ? "The preview file is damaged or could not be decoded."
                  : mediaError?.code === 2
                    ? "The preview could not be downloaded. Check the connection and try again."
                    : "Unable to load preview.");
            clearPlayRequest();
            setWaiting(false);
            setLoadError(detail);
            if (!unlocked) setMode("unavailable");
          }}
        />

        {showPoster ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={posterUrl || ""}
            alt=""
            className="pointer-events-none absolute inset-0 z-[1] h-full w-full bg-[#1C1C20] object-contain"
            style={chromeLayerStyle}
          />
        ) : null}

        {showBuffering ? (
          <div
            className="pointer-events-none absolute inset-0 z-[2] flex items-center justify-center bg-black/20"
            style={chromeLayerStyle}
          >
            <Loader2 className="h-8 w-8 animate-spin text-[#FF7A00]" />
          </div>
        ) : null}

        {!unlocked && mode === "unavailable" ? (
          <div
            className="absolute inset-0 z-[4] flex flex-col items-center justify-center bg-[#1C1C20] px-6 text-center"
            style={chromeLayerStyle}
          >
            <p className="text-[16px] font-bold text-[#F4F4F5]">Unable to load preview. Please try again.</p>
            {loadError ? <p className="mt-2 max-w-sm text-[13px] text-[#A1A1AA]">{loadError}</p> : null}
            <button
              type="button"
              onClick={retryLoad}
              className="mt-4 h-11 rounded-lg bg-[#FF7A00] px-5 text-[14px] font-bold text-white"
            >
              Retry
            </button>
          </div>
        ) : null}

        {showPlayOverlay ? (
          <button
            type="button"
            aria-label="Play preview"
            onClick={onPlayButtonClick}
            className="absolute inset-0 z-[3] flex min-h-0 touch-manipulation items-center justify-center bg-transparent"
            style={chromeLayerStyle}
          >
            <span className="pointer-events-none flex h-16 w-16 items-center justify-center rounded-full bg-[#FF7A00] shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
              <Play className="ml-0.5 h-7 w-7 fill-white text-white" />
            </span>
          </button>
        ) : null}

        <ModalPortal
          open={!unlocked && showUnlock}
          onClose={closeUnlock}
          labelledBy="unlock-preview-title"
          className="max-w-[340px]"
        >
          <div className="relative w-full rounded-2xl bg-[#1C1C20] p-5 text-center shadow-2xl">
            <button
              type="button"
              aria-label="Close"
              onClick={closeUnlock}
              className="absolute top-3 right-3 inline-flex h-8 w-8 min-h-0 items-center justify-center rounded-full text-[#A1A1AA] hover:bg-white/5 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
            <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#FF7A00]/12">
              <Lock className="h-5 w-5 text-[#FF7A00]" strokeWidth={2} />
            </span>
            <h2 id="unlock-preview-title" className="mt-3 text-[18px] font-bold text-white">
              Want to watch the full video?
            </h2>
            <p className="mt-2 text-[14px] leading-snug text-[#A1A1AA]">
              Unlock the full video instantly for only {formatInrFromPaise(pricePaise)}.
            </p>
            <button
              type="button"
              onClick={() => {
                closeUnlock();
                onUnlock?.();
              }}
              className="mt-5 flex h-12 min-h-0 w-full items-center justify-center rounded-lg bg-[#FF7A00] text-[15px] font-bold text-white"
            >
              Unlock Now — {formatInrFromPaise(pricePaise)}
            </button>
            <button
              type="button"
              onClick={replayPreview}
              className="mt-3 flex h-11 min-h-0 w-full items-center justify-center rounded-lg border border-[#3F3F46] bg-transparent text-[14px] font-medium text-[#F4F4F5]"
            >
              Watch Preview Again
            </button>
          </div>
        </ModalPortal>
      </div>

      <div className="relative mt-2 flex items-center justify-between text-[12px] text-[#A1A1AA]">
        <span>
          {formatDuration(timelineCurrent)} / {formatDuration(fullDuration)}
        </span>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label={muted ? "Unmute" : "Mute"}
              onClick={toggleMute}
              className="inline-flex h-8 w-8 min-h-0 items-center justify-center"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              aria-label="Volume"
              onChange={(event) => changeVolume(Number(event.target.value))}
              className="h-1 w-16 cursor-pointer accent-[#FF7A00] md:w-20"
            />
          </div>
          <button
            type="button"
            aria-label="Fullscreen"
            onClick={toggleFullscreen}
            className="inline-flex h-8 w-8 min-h-0 items-center justify-center"
          >
            <Maximize className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div
        ref={barRef}
        role="slider"
        aria-label="Seek"
        aria-valuemin={0}
        aria-valuemax={Math.round(fullDuration)}
        aria-valuenow={Math.round(timelineCurrent)}
        tabIndex={0}
        onPointerDown={onBarPointerDown}
        onPointerMove={onBarPointerMove}
        onPointerUp={onBarPointerUp}
        onPointerCancel={onBarPointerUp}
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          const step = event.key === "ArrowRight" ? 1 : -1;
          applyTimelineSeek((timelineCurrent + step) / Math.max(fullDuration, 1), false);
        }}
        className="relative mt-1.5 h-5 w-full cursor-pointer touch-none select-none"
      >
        <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 overflow-visible rounded-full bg-[#1F1F23]">
          {lockedBeforePct > 0 ? (
            <div
              className="absolute inset-y-0 rounded-full bg-[#3F3F46]"
              style={{ left: 0, width: `${lockedBeforePct}%` }}
            />
          ) : null}
          <div
            className="absolute inset-y-0 rounded-full bg-[#FF7A00]/40"
            style={{ left: `${previewStartPct}%`, width: `${previewWidthPct}%` }}
          />
          <div
            className="absolute inset-y-0 rounded-full bg-[#FF7A00]"
            style={{ left: `${previewStartPct}%`, width: `${Math.max(0, previewWidthPct - remainingPreviewPct)}%` }}
          />
          {lockedWidthPct > 0 ? (
            <div
              className="absolute inset-y-0 rounded-full bg-[#3F3F46]"
              style={{ left: `${lockedStartPct}%`, width: `${lockedWidthPct}%` }}
            />
          ) : null}
        </div>
        {showLock ? (
          <span
            className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 text-[#71717A]"
            style={{ left: `${lockCenterPct}%` }}
          >
            <Lock className="h-3 w-3" strokeWidth={2} />
          </span>
        ) : null}
        <span
          className="pointer-events-none absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/80 bg-[#FF7A00] shadow-[0_0_0_1px_rgba(0,0,0,0.35)]"
          style={{ left: `${playedPct}%` }}
        />
      </div>
    </div>
  );
}
