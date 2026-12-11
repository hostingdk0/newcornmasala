import QRCode from "qrcode";
import { getEnv } from "@/lib/env";
import { paiseToRupees } from "@/lib/utils";

const UPI_VPA_RE = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,64}$/;

export const UPI_APP_EXAMPLES = ["Google Pay", "PhonePe", "Paytm", "BHIM"] as const;

export type UpiCheckoutPayload = {
  publicId: number;
  title: string;
  amountPaise: number;
  amountLabel: string;
  qrDataUrl: string;
  demonstration: boolean;
  status: "PENDING";
  instruction: string;
  supportedApps: typeof UPI_APP_EXAMPLES;
};

export function formatUpiAmount(paise: number): string {
  return paiseToRupees(Math.round(paise)).toFixed(2);
}

export function approvedMerchantVpa(): string | null {
  const vpa = getEnv().merchantUpiId;
  if (!vpa || !UPI_VPA_RE.test(vpa)) return null;
  return vpa;
}

export function isMerchantUpiConfigured(): boolean {
  return Boolean(approvedMerchantVpa());
}

export function buildUpiPayUri(opts: {
  vpa: string;
  payeeName: string;
  amountPaise: number;
  note: string;
}): string {
  const am = formatUpiAmount(opts.amountPaise);
  const pn = encodeURIComponent(opts.payeeName);
  const tn = encodeURIComponent(opts.note.slice(0, 50));
  // Keep `@` in the VPA unencoded — many UPI apps reject pa=user%40bank.
  return `upi://pay?pa=${opts.vpa}&pn=${pn}&am=${am}&cu=INR&tn=${tn}`;
}

/** Payload UPI apps cannot settle — used until an approved merchant VPA is set. */
export function buildDemonstrationPayload(opts: {
  publicId: number;
  amountPaise: number;
}): string {
  const params = new URLSearchParams({
    mode: "demonstration",
    payable: "false",
    publicId: String(opts.publicId),
    am: formatUpiAmount(opts.amountPaise),
    cu: "INR",
    note: "Non-payable demonstration QR. Merchant UPI is not configured.",
  });
  return `masalacorn://demo-checkout?${params.toString()}`;
}

export async function generateCheckoutQr(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    errorCorrectionLevel: "M",
    margin: 1,
    width: 320,
    color: { dark: "#111111", light: "#ffffff" },
  });
}

export async function createUpiCheckoutQr(input: {
  publicId: number;
  title: string;
  amountPaise: number;
}): Promise<UpiCheckoutPayload> {
  const vpa = approvedMerchantVpa();
  const demonstration = !vpa;
  const payload = demonstration
    ? buildDemonstrationPayload({
        publicId: input.publicId,
        amountPaise: input.amountPaise,
      })
    : buildUpiPayUri({
        vpa,
        payeeName: getEnv().merchantUpiName || "MasalaCorn",
        amountPaise: input.amountPaise,
        note: `MasalaCorn ${input.publicId}`,
      });

  return {
    publicId: input.publicId,
    title: input.title,
    amountPaise: input.amountPaise,
    amountLabel: formatUpiAmount(input.amountPaise),
    qrDataUrl: await generateCheckoutQr(payload),
    demonstration,
    status: "PENDING",
    instruction: "Scan using any UPI app",
    supportedApps: UPI_APP_EXAMPLES,
  };
}
