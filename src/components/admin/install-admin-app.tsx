"use client";

import { useEffect, useState } from "react";
import { Smartphone, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ModalPortal } from "@/components/ui/portal";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function isStandalone() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    ("standalone" in window.navigator && Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone))
  );
}

function isIos() {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent;
  const iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return iOS && !("MSStream" in window);
}

export function InstallAdminAppButton({ className }: { className?: string }) {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [standalone, setStandalone] = useState(false);
  const [iosHelp, setIosHelp] = useState(false);

  useEffect(() => {
    setStandalone(isStandalone());
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    const onChange = () => setStandalone(isStandalone());
    window.matchMedia("(display-mode: standalone)").addEventListener("change", onChange);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.matchMedia("(display-mode: standalone)").removeEventListener("change", onChange);
    };
  }, []);

  if (standalone) return null;

  async function install() {
    if (deferred) {
      await deferred.prompt();
      await deferred.userChoice;
      setDeferred(null);
      return;
    }
    if (isIos()) {
      setIosHelp(true);
      return;
    }
    setIosHelp(true);
  }

  return (
    <>
      <button
        type="button"
        onClick={install}
        className={cn(
          "flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground",
          className,
        )}
      >
        <Smartphone className="h-4 w-4" />
        Install Admin App
      </button>
      <ModalPortal
        open={iosHelp}
        onClose={() => setIosHelp(false)}
        overlayClassName="items-end sm:items-center"
        className="max-w-sm"
      >
          <div className="w-full rounded-2xl bg-[#1C1C20] p-5">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-base font-semibold text-white">Add MasalaCorn Admin to Home Screen</h2>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setIosHelp(false)}
                className="inline-flex h-9 w-9 min-h-0 items-center justify-center text-[#A1A1AA]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {isIos() ? (
              <ol className="mt-3 list-decimal space-y-2 pl-4 text-sm text-[#A1A1AA]">
                <li>Tap the Share button in Safari.</li>
                <li>Scroll and tap Add to Home Screen.</li>
                <li>Tap Add. Open MC Admin from your home screen.</li>
              </ol>
            ) : (
              <p className="mt-3 text-sm text-[#A1A1AA]">
                Use your browser menu and choose Install app or Add to Home screen. Chrome and Edge on Android and
                desktop support a one-tap install prompt when it is available.
              </p>
            )}
            <button
              type="button"
              onClick={() => setIosHelp(false)}
              className="mt-4 flex h-11 w-full items-center justify-center rounded-lg bg-[#FF7A00] text-sm font-semibold text-white"
            >
              Got it
            </button>
          </div>
      </ModalPortal>
    </>
  );
}
