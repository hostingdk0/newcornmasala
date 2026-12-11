"use client";

import { useEffect, useRef, useState } from "react";
import { Lock, Maximize, Play, Volume2, VolumeX, X } from "lucide-react";
import { formatDuration, formatInrFromPaise } from "@/lib/utils";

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
  pricePaise: number;
  processing?: boolean;
  onPreviewPlay?: () => void;
  onUnlock?: () => void;
};

export function VideoPlayer({
  previewUrl,
  fullUrl,
  posterUrl,
  unlocked,
  durationSec,
  pricePaise,
  processing = false,
  onPreviewPlay,
  onUnlock,
}: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const src = unlocked ? fullUrl : previewUrl;
  const [mode, setMode] = useState<PlayerMode>(
    unlocked ? "unlocked" : src || processing ? "loading" : "unavailable",
  );
  const [showPurchase, setShowPurchase] = useState(false);
  const [current, setCurrent] = useState(0);
  const [mediaDuration, setMediaDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(true);
  const [portrait, setPortrait] = useState(false);
  const [aspect, setAspect] = useState("16 / 9");
  const tracked = useRef(false);

  useEffect(() => {
    tracked.current = false;
    setCurrent(0);
    setShowPurchase(false);
    setPaused(true);
    setPortrait(false);
    setAspect("16 / 9");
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
    if (video && video.readyState >= 1) {
      const duration = video.duration;
      setMediaDuration(Number.isFinite(duration) ? duration : 0);
      setMode("ready");
    } else {
      setMediaDuration(0);
      setMode("loading");
    }
  }, [unlocked, src, processing]);

  const displayDuration = durationSec > 0 ? durationSec : mediaDuration;
  const barDuration = unlocked
    ? displayDuration || mediaDuration
    : mediaDuration || displayDuration;
  const progress = barDuration > 0 ? Math.min(100, (current / barDuration) * 100) : 0;
  const showPlayOverlay =
    paused && !showPurchase && mode !== "loading" && mode !== "unavailable";

  function replayPreview() {
    const video = videoRef.current;
    if (!video || !previewUrl || unlocked) return;
    setShowPurchase(false);
    video.currentTime = 0;
    setCurrent(0);
    setMode("playing");
    video.play().catch(() => setMode("paused"));
  }

  function togglePlay() {
    const video = videoRef.current;
    if (!video || !src || showPurchase) return;
    if (mode === "ended" && !unlocked) {
      replayPreview();
      return;
    }
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  }

  function toggleMute() {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setMuted(video.muted);
  }

  function toggleFullscreen() {
    const node = shellRef.current;
    if (!node) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
      return;
    }
    node.requestFullscreen().catch(() => {});
  }

  function seek(event: React.MouseEvent<HTMLDivElement>) {
    const video = videoRef.current;
    if (!video || !src || showPurchase) return;
    const duration = video.duration || mediaDuration;
    if (!duration) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    video.currentTime = ratio * duration;
    setCurrent(video.currentTime);
  }

  function retryLoad() {
    const video = videoRef.current;
    if (!src) return;
    setMode("loading");
    if (video) {
      video.load();
    }
  }

  return (
    <div ref={shellRef} className="w-full">
      <div className="relative overflow-hidden rounded-[12px] bg-[#1C1C20]">
        <video
          ref={videoRef}
          key={src || "empty"}
          className={
            portrait
              ? "mx-auto h-[min(80vh,720px)] w-auto max-w-full bg-[#1C1C20] object-contain"
              : "aspect-video w-full bg-[#1C1C20] object-contain"
          }
          style={portrait ? { aspectRatio: aspect } : undefined}
          poster={posterUrl || undefined}
          playsInline
          preload="metadata"
          controls={false}
          src={src || undefined}
          onClick={togglePlay}
          onLoadedMetadata={() => {
            const video = videoRef.current;
            const duration = video?.duration || 0;
            setMediaDuration(Number.isFinite(duration) ? duration : 0);
            const width = video?.videoWidth || 0;
            const height = video?.videoHeight || 0;
            if (width && height) {
              setPortrait(height > width);
              setAspect(`${width} / ${height}`);
            }
            if (!unlocked) setMode((prev) => (prev === "playing" ? prev : "ready"));
          }}
          onCanPlay={() => {
            if (!unlocked) {
              setMode((prev) =>
                prev === "playing" || prev === "ended" || prev === "paused" ? prev : "ready",
              );
            }
          }}
          onPlay={() => {
            setPaused(false);
            setMode(unlocked ? "unlocked" : "playing");
            if (!unlocked && !tracked.current) {
              tracked.current = true;
              onPreviewPlay?.();
            }
          }}
          onPause={() => {
            setPaused(true);
            if (mode === "ended") return;
            setMode(unlocked ? "unlocked" : "paused");
          }}
          onTimeUpdate={() => {
            setCurrent(videoRef.current?.currentTime || 0);
          }}
          onEnded={() => {
            setPaused(true);
            setMode("ended");
            setCurrent(videoRef.current?.duration || current);
            if (!unlocked) setShowPurchase(true);
          }}
          onError={() => {
            if (!unlocked) setMode("unavailable");
          }}
        />

        {!unlocked && mode === "loading" ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#1C1C20]/80 text-center">
            <p className="text-[14px] text-[#A1A1AA]">Loading preview…</p>
          </div>
        ) : null}

        {!unlocked && mode === "unavailable" ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#1C1C20] px-6 text-center">
            <p className="text-[16px] font-bold text-[#F4F4F5]">Unable to load preview. Please try again.</p>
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
            aria-label="Play"
            onClick={togglePlay}
            className="absolute inset-0 flex items-center justify-center bg-transparent"
          >
            <span className="flex h-10 w-10 min-h-0 items-center justify-center rounded-full bg-[#FF7A00]">
              <Play className="ml-0.5 h-4 w-4 fill-white text-white" />
            </span>
          </button>
        ) : null}

        {!unlocked && showPurchase ? (
          <div className="absolute inset-0 flex items-center justify-center bg-black/55 p-4">
            <div className="relative w-full max-w-[360px] rounded-2xl bg-[#1C1C20] p-6 text-center shadow-2xl">
              <button
                type="button"
                aria-label="Close"
                onClick={() => setShowPurchase(false)}
                className="absolute top-3 right-3 inline-flex h-8 w-8 min-h-0 items-center justify-center text-[#A1A1AA]"
              >
                <X className="h-4 w-4" />
              </button>
              <Lock className="mx-auto h-8 w-8 text-[#FF7A00]" strokeWidth={1.75} />
              <h2 className="mt-3 text-[18px] font-bold text-white">Want to watch the full video?</h2>
              <p className="mt-2 text-[14px] text-[#A1A1AA]">
                Unlock the full video instantly for only {formatInrFromPaise(pricePaise)}.
              </p>
              <button
                type="button"
                onClick={onUnlock}
                className="mt-5 flex h-12 min-h-0 w-full items-center justify-center rounded-lg bg-[#FF7A00] text-[15px] font-bold text-white"
              >
                Unlock Full Video — {formatInrFromPaise(pricePaise)}
              </button>
              <button
                type="button"
                onClick={replayPreview}
                className="mt-3 flex h-11 min-h-0 w-full items-center justify-center rounded-lg border border-[#3F3F46] bg-transparent text-[14px] font-medium text-[#F4F4F5]"
              >
                Watch Preview Again
              </button>
            </div>
          </div>
        ) : null}
      </div>

      <div className="mt-2 flex items-center justify-between text-[12px] text-[#A1A1AA]">
        <span>
          {formatDuration(current)} / {formatDuration(displayDuration)}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label={muted ? "Unmute" : "Mute"}
            onClick={toggleMute}
            className="inline-flex h-8 w-8 min-h-0 items-center justify-center"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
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
        role="slider"
        aria-label="Seek"
        aria-valuemin={0}
        aria-valuemax={Math.round(barDuration)}
        aria-valuenow={Math.round(current)}
        tabIndex={0}
        onClick={seek}
        className="mt-1.5 h-3 w-full cursor-pointer overflow-hidden rounded-full bg-[#2C2C30]"
      >
        <div className="h-full bg-[#FF7A00]" style={{ width: `${progress}%` }} />
      </div>
    </div>
  );
}
