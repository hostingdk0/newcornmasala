"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export function ReportForm() {
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    const res = await fetch("/api/reports", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        publicId: form.get("publicId") || null,
        email: form.get("email"),
        reason: form.get("reason"),
        details: form.get("details"),
      }),
    });
    setBusy(false);
    if (!res.ok) toast.error("Could not submit report");
    else {
      toast.success("Report received. We will review it.");
      e.currentTarget.reset();
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-8 space-y-4">
      <div className="space-y-2">
        <Label>Video ID (optional)</Label>
        <Input name="publicId" placeholder="1000" />
      </div>
      <div className="space-y-2">
        <Label>Email</Label>
        <Input name="email" type="email" required />
      </div>
      <div className="space-y-2">
        <Label>Reason</Label>
        <select name="reason" className="h-11 w-full rounded-lg border border-input bg-[#0c0c0e] px-3 text-sm" required>
          <option value="copyright">Copyright</option>
          <option value="privacy">Privacy</option>
          <option value="illegal">Illegal content</option>
          <option value="age-inappropriate">Age-inappropriate</option>
          <option value="other">Other</option>
        </select>
      </div>
      <div className="space-y-2">
        <Label>Details</Label>
        <Textarea name="details" required minLength={10} />
      </div>
      <Button disabled={busy}>{busy ? "Sending..." : "Submit report"}</Button>
    </form>
  );
}
