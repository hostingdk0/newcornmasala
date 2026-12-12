"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { useBodyScrollLock, useModalLayer } from "@/components/ui/body-scroll-lock";

export function Portal({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return createPortal(children, document.body);
}

type ModalPortalProps = {
  open: boolean;
  onClose?: () => void;
  children: ReactNode;
  labelledBy?: string;
  className?: string;
  overlayClassName?: string;
};

export function ModalPortal({
  open,
  onClose,
  children,
  labelledBy,
  className,
  overlayClassName,
}: ModalPortalProps) {
  useBodyScrollLock(open);
  useModalLayer(open);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <Portal>
      <div
        data-modal-root=""
        className={cn(
          "pointer-events-auto fixed inset-0 z-[10000] flex items-center justify-center overscroll-contain bg-black/70 p-4",
          overlayClassName,
        )}
        role="presentation"
        style={{ isolation: "isolate", zIndex: 10000, transform: "translateZ(0)" }}
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={labelledBy}
          className={cn("relative z-[1] max-h-[100dvh] w-full", className)}
          onClick={(event) => event.stopPropagation()}
        >
          {children}
        </div>
      </div>
    </Portal>
  );
}
