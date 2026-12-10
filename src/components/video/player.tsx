"use client";

import { useEffect, useRef, useState } from "react";
import { Lock, Maximize, Play, Volume2, VolumeX } from "lucide-react";
import { formatDuration } from "@/lib/utils";

type Props = {
  previewUrl: string | null;
  fullUrl: string | null;
  posterUrl: string | null;
  unlocked: boolean;
  durationSec: number;
  onPreviewPlay?: () => void;
};

export function VideoPlayer({
  previewUrl,
  fullUrl,
  posterUrl,
  unlocked,
  durationSec,
  onPreviewPlay,
}: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const src = unlocked ? fullUrl : previewUrl;
  const [overlay, setOverlay] = useState(!unlocked);
  const [current, setCurrent] = useState(0);
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(true);
  const tracked = useRef(false);

  useEffect(() => {
    setOverlay(!unlocked);
    tracked.current = false;
    setCurrent(0);
  }, [unlocked, src]);

  function replayPreview() {
    const video = videoRef.current;
    if (!video || !src) return;
    setOverlay(false);
    video.currentTime = 0;
    video.play().catch(() => {});
  }

  function togglePlay() {
    const video = videoRef.current;
    if (!video || overlay) return;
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

  const progress = durationSec > 0 ? Math.min(100, (current / durationSec) * 100) : 0;

  return (
    <div ref={shellRef} className="w-full">
      <div className="relative overflow-hidden rounded-[12px] bg-[#1C1C20]">
        <video
          ref={videoRef}
          key={src || "empty"}
          className="aspect-video w-full bg-[#1C1C20] object-contain"
          poster={posterUrl || undefined}
          playsInline
          preload="metadata"
          controls={false}
          src={src || undefined}
          onClick={togglePlay}
          onPlay={() => {
            setPaused(false);
            if (!unlocked && !tracked.current) {
              tracked.current = true;
              onPreviewPlay?.();
            }
          }}
          onPause={() => setPaused(true)}
          onTimeUpdate={() => {
            setCurrent(videoRef.current?.currentTime || 0);
          }}
          onEnded={() => {
            setPaused(true);
            if (!unlocked) {
              setOverlay(true);
              setCurrent(videoRef.current?.duration || current);
            }
          }}
        />
        {(!unlocked && overlay) || !src ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#1C1C20] text-center">
            <Lock className="h-8 w-8 text-[#FF7A00]" strokeWidth={1.75} />
            <p className="mt-3 text-[16px] font-bold text-[#F4F4F5]">Full video locked</p>
            <p className="mt-1 text-[13px] text-[#A1A1AA]">Free preview ended</p>
            <button
              type="button"
              aria-label="Replay preview"
              onClick={replayPreview}
              disabled={!previewUrl}
              className="mt-4 flex h-10 w-10 min-h-0 items-center justify-center rounded-full bg-[#FF7A00] text-white disabled:opacity-50"
            >
              <Play className="ml-0.5 h-4 w-4 fill-white" />
            </button>
          </div>
        ) : paused ? (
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
      </div>

      <div className="mt-2 flex items-center justify-between text-[12px] text-[#A1A1AA]">
        <span>
          {formatDuration(current)} / {formatDuration(durationSec)}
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
      <div className="mt-1.5 h-[3px] w-full overflow-hidden rounded-full bg-[#2C2C30]">
        <div className="h-full bg-[#FF7A00]" style={{ width: `${progress}%` }} />
      </div>
    </div>
  );
}
