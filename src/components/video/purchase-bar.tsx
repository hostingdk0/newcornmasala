"use client";

import { Button } from "@/components/ui/button";
import { formatInrFromPaise } from "@/lib/utils";

export function StickyPurchaseBar({
  visible,
  pricePaise,
  onUnlock,
}: {
  visible: boolean;
  pricePaise: number;
  onUnlock: () => void;
}) {
  if (!visible) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-background/95 p-3 backdrop-blur md:hidden">
      <Button className="w-full" size="lg" onClick={onUnlock}>
        Unlock Full Video — {formatInrFromPaise(pricePaise)}
      </Button>
    </div>
  );
}
