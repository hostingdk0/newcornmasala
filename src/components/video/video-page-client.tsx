"use client";

import { useState } from "react";
import {
  CircleCheck,
  Download,
  Share2,
  ShieldCheck,
  Unlock,
} from "lucide-react";
import { VideoPlayer } from "@/components/video/player";
import { AuthModal } from "@/components/auth/auth-modal";
import { formatDurationLong, formatInrExact, formatInrFromPaise } from "@/lib/utils";
import { toast } from "sonner";

type Props = {
  publicId: number;
  title: string;
  durationSec: number;
  pricePaise: number;
  previewUrl: string | null;
  fullUrl: string | null;
  posterUrl: string | null;
  unlocked: boolean;
  allowDownload: boolean;
  downloadUrl: string | null;
  pageUrl: string;
  qualityLabel: string | null;
  secureCheckout: boolean;
  purchased?: boolean;
  loggedIn: boolean;
  processing?: boolean;
};

export function VideoPageClient(props: Props) {
  const [busy, setBusy] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [loggedIn, setLoggedIn] = useState(props.loggedIn);

  async function trackPreview() {
    fetch("/api/analytics/event", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ publicId: props.publicId, event: "preview_play" }),
    }).catch(() => {});
  }

  async function share() {
    try {
      if (navigator.share) {
        await navigator.share({ title: props.title, url: props.pageUrl });
        return;
      }
      await navigator.clipboard.writeText(props.pageUrl);
      toast.success("Link copied");
    } catch {
      await navigator.clipboard.writeText(props.pageUrl);
      toast.success("Link copied");
    }
  }

  async function startPayment() {
    if (props.unlocked) return;
    setBusy(true);
    try {
      const res = await fetch("/api/payments/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ publicId: props.publicId }),
      });
      const data = await res.json();
      if (res.status === 401) {
        setAuthOpen(true);
        setBusy(false);
        return;
      }
      if (!res.ok) throw new Error(data.error || "Could not start payment");
      window.location.href = data.redirectUrl;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Payment failed");
      setBusy(false);
    }
  }

  function requestUnlock() {
    if (props.unlocked) return;
    if (!loggedIn) {
      setAuthOpen(true);
      return;
    }
    startPayment();
  }

  const meta = [formatDurationLong(props.durationSec), props.qualityLabel].filter(Boolean).join(" · ");

  return (
    <div className="overflow-x-hidden">
      <VideoPlayer
        previewUrl={props.previewUrl}
        fullUrl={props.fullUrl}
        posterUrl={props.posterUrl}
        unlocked={props.unlocked}
        durationSec={props.durationSec}
        pricePaise={props.pricePaise}
        processing={props.processing}
        onPreviewPlay={trackPreview}
        onUnlock={requestUnlock}
      />

      <div className="mt-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[18px] leading-snug font-bold text-[#F4F4F5]">{props.title}</h1>
          <p className="mt-1 text-[13px] text-[#A1A1AA]">{meta}</p>
        </div>
        <button
          type="button"
          aria-label="Share"
          onClick={share}
          className="mt-0.5 inline-flex h-8 w-8 min-h-0 shrink-0 items-center justify-center text-[#A1A1AA]"
        >
          <Share2 className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-4 rounded-[12px] bg-[#141416] p-[14px]">
        <p className="text-[12px] text-[#A1A1AA]">One-time purchase</p>
        <p className="mt-1 text-[28px] leading-none font-bold text-[#F4F4F5]">
          {formatInrExact(props.pricePaise)}
        </p>
        <ul className="mt-4 space-y-2.5">
          <Benefit>Full video access</Benefit>
          {props.qualityLabel ? <Benefit>HD quality</Benefit> : null}
          {props.allowDownload ? <Benefit>Video download</Benefit> : null}
        </ul>

        {!props.unlocked ? (
          <button
            type="button"
            onClick={requestUnlock}
            disabled={busy}
            className="mt-4 flex h-12 min-h-0 w-full items-center justify-center gap-2 rounded-lg bg-[#FF7A00] text-[15px] font-bold text-white disabled:opacity-60"
          >
            <Unlock className="h-4 w-4" />
            {busy
              ? "Starting checkout..."
              : `Unlock Full Video — ${formatInrFromPaise(props.pricePaise)}`}
          </button>
        ) : (
          <p className="mt-4 text-center text-[13px] font-medium text-emerald-400">
            {props.purchased ? "Purchase confirmed. Full video unlocked." : "Full video unlocked"}
          </p>
        )}

        {props.unlocked && props.allowDownload && props.downloadUrl ? (
          <a
            href={props.downloadUrl}
            className="mt-3 flex h-11 min-h-0 w-full items-center justify-center gap-2 rounded-lg border border-[#2C2C30] bg-transparent text-[14px] text-[#F4F4F5]"
          >
            <Download className="h-4 w-4" />
            Download Video
          </a>
        ) : (
          <button
            type="button"
            disabled
            className="mt-3 flex h-11 min-h-0 w-full items-center justify-center gap-2 rounded-lg border border-[#2C2C30] bg-transparent text-[14px] text-[#A1A1AA]"
          >
            <Download className="h-4 w-4" />
            Download after purchase
          </button>
        )}
      </div>

      {props.secureCheckout ? (
        <p className="mt-3 flex items-center justify-center gap-1.5 text-[12px] text-[#A1A1AA]">
          <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
          Secure checkout
        </p>
      ) : null}

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={() => {
          setLoggedIn(true);
          setAuthOpen(false);
          startPayment();
        }}
      />
    </div>
  );
}

function Benefit({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2 text-[13px] text-[#F4F4F5]">
      <CircleCheck className="h-4 w-4 shrink-0 text-[#FF7A00]" strokeWidth={1.75} />
      {children}
    </li>
  );
}
