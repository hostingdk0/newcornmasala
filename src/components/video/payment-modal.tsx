"use client";

import { useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { formatInrExact } from "@/lib/utils";
import { BrandLogo } from "@/components/site/wordmark";

const PAYMENT_APP_LOGOS = [
  { name: "Google Pay", src: "/payment-apps/google-pay.svg" },
  { name: "PhonePe", src: "/payment-apps/phonepe.svg" },
  { name: "Paytm", src: "/payment-apps/paytm.svg" },
  { name: "BHIM", src: "/payment-apps/bhim.svg" },
] as const;

export type CheckoutResponse = {
  publicId: number;
  title: string;
  amountPaise: number;
  amountLabel: string;
  qrDataUrl: string;
  demonstration: boolean;
  status: "PENDING";
  instruction: string;
  supportedApps: string[];
};

type Props = {
  open: boolean;
  publicId: number;
  fallbackTitle: string;
  fallbackPricePaise: number;
  onClose: () => void;
};

export function PaymentModal({
  open,
  publicId,
  fallbackTitle,
  fallbackPricePaise,
  onClose,
}: Props) {
  const [checkout, setCheckout] = useState<CheckoutResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    fetch(`/api/payments/checkout?publicId=${publicId}`)
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as
          | (CheckoutResponse & { error?: string })
          | null;
        if (!res.ok) {
          throw new Error(data?.error || "Could not load checkout.");
        }
        if (!data?.qrDataUrl || typeof data.amountPaise !== "number") {
          throw new Error("Checkout is not ready.");
        }
        return data;
      })
      .then((data) => {
        if (!cancelled) setCheckout(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load checkout.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, publicId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  const title = checkout?.title || fallbackTitle;
  const amountPaise = checkout?.amountPaise ?? fallbackPricePaise;
  const amountLabel = formatInrExact(amountPaise);
  const instruction = checkout?.instruction || "Scan using any UPI app";

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payment-modal-title"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[92dvh] w-full max-w-[380px] flex-col overflow-hidden rounded-t-2xl bg-[#1C1C20] shadow-2xl sm:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="relative shrink-0 px-5 pt-4 pr-12 pb-2">
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="absolute top-3 right-3 inline-flex h-9 w-9 min-h-0 items-center justify-center rounded-full text-[#A1A1AA] hover:bg-white/5 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
          <BrandLogo href={null} size="compact" imgClassName="max-w-[168px]" />
          <h2 id="payment-modal-title" className="mt-3 text-[17px] font-bold text-white">
            Unlock Full Video
          </h2>
          <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-[#A1A1AA]">{title}</p>
          <p className="mt-2 text-[30px] leading-none font-bold tracking-tight text-white">
            {amountLabel}
          </p>
        </div>

        <div className="min-h-0 overflow-y-auto px-5 pb-5">
          <div className="mt-2 flex justify-center">
            <div className="rounded-2xl bg-white p-2.5">
              {checkout?.qrDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={checkout.qrDataUrl}
                  alt="UPI payment QR code"
                  width={240}
                  height={240}
                  className="h-[188px] w-[188px] sm:h-[228px] sm:w-[228px]"
                />
              ) : (
                <div
                  className="h-[188px] w-[188px] rounded-xl bg-[#F4F4F5] sm:h-[228px] sm:w-[228px]"
                  aria-hidden
                />
              )}
            </div>
          </div>

          <p className="mt-2.5 text-center text-[13px] font-medium text-[#F4F4F5]">{instruction}</p>
          <p className="mt-0.5 text-center text-[15px] font-bold text-white">Pay {amountLabel}</p>

          <div className="mt-2.5 flex items-center justify-center gap-1.5 sm:gap-2">
            {PAYMENT_APP_LOGOS.map((app) => (
              <div
                key={app.name}
                className="flex h-8 w-[4.15rem] shrink-0 items-center justify-center rounded-lg bg-white px-1.5 sm:h-9 sm:w-[4.6rem]"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={app.src}
                  alt={app.name}
                  className="h-[18px] w-auto max-w-full object-contain sm:h-5"
                />
              </div>
            ))}
          </div>

          {checkout?.demonstration ? (
            <p className="mt-2 text-center text-[11px] leading-snug text-[#A1A1AA]">
              Demonstration QR — payments are not collected until a merchant UPI ID is configured.
            </p>
          ) : null}

          {error ? <p className="mt-2 text-center text-[12px] text-red-400">{error}</p> : null}

          <div className="mt-4 flex flex-col items-center gap-1">
            <WaitingSpinner />
            <p className="text-[13px] font-medium text-[#F4F4F5]">Waiting for payment confirmation...</p>
            <p className="text-[12px] text-[#A1A1AA]">Please keep this window open.</p>
            <p className="mt-0.5 text-[10px] font-semibold tracking-[0.14em] text-[#FF7A00] uppercase">
              Pending
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function WaitingSpinner() {
  return <Loader2 className="h-5 w-5 animate-spin text-[#FF7A00]" aria-hidden />;
}
