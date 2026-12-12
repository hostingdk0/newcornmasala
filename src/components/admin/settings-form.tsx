"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { WebsiteSettings } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { paiseToRupees } from "@/lib/utils";
import { toast } from "sonner";

export function SettingsForm({ settings }: { settings: WebsiteSettings }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    const res = await fetch("/api/admin/settings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        websiteName: form.get("websiteName"),
        accentColor: form.get("accentColor"),
        defaultPricePaise: Math.round(Number(form.get("defaultPriceRupees")) * 100),
        defaultPreviewDuration: Number(form.get("defaultPreviewDuration")),
        supportEmail: form.get("supportEmail"),
        homepageMode: form.get("homepageMode"),
        showRelatedVideos: form.get("showRelatedVideos") === "on",
        downloadsEnabled: form.get("downloadsEnabled") === "on",
        maintenanceMode: form.get("maintenanceMode") === "on",
        indexingEnabled: form.get("indexingEnabled") === "on",
        ageRestrictionEnabled: form.get("ageRestrictionEnabled") === "on",
        ageRestrictionLabel: form.get("ageRestrictionLabel"),
        legalNotice: form.get("legalNotice"),
        privacyPolicy: form.get("privacyPolicy"),
        terms: form.get("terms"),
        refundPolicy: form.get("refundPolicy"),
      }),
    });
    setBusy(false);
    if (!res.ok) toast.error("Could not save settings");
    else {
      toast.success("Settings saved");
      router.refresh();
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label>Website name</Label>
          <Input name="websiteName" defaultValue={settings.websiteName} required />
        </div>
        <div className="space-y-2">
          <Label>Brand accent colour</Label>
          <Input name="accentColor" defaultValue={settings.accentColor} />
        </div>
        <div className="space-y-2">
          <Label>Default video price (INR)</Label>
          <Input name="defaultPriceRupees" type="number" min={1} defaultValue={paiseToRupees(settings.defaultPricePaise)} />
        </div>
        <div className="space-y-2">
          <Label>Default preview duration</Label>
          <Input name="defaultPreviewDuration" type="number" min={1} defaultValue={settings.defaultPreviewDuration} />
        </div>
        <div className="space-y-2">
          <Label>Support email</Label>
          <Input name="supportEmail" type="email" defaultValue={settings.supportEmail} />
        </div>
        <div className="space-y-2">
          <Label>Homepage visibility</Label>
          <select
            name="homepageMode"
            defaultValue={settings.homepageMode}
            className="h-11 w-full rounded-lg border border-input bg-[#0c0c0e] px-3 text-base md:text-sm"
          >
            <option value="catalogue">Public catalogue</option>
            <option value="landing">Minimal landing (no catalogue)</option>
          </select>
        </div>
      </div>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="showRelatedVideos" defaultChecked={settings.showRelatedVideos} className="h-5 w-5 accent-[#FF7A00]" /> Related videos</label>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="downloadsEnabled" defaultChecked={settings.downloadsEnabled} className="h-5 w-5 accent-[#FF7A00]" /> Download availability</label>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="maintenanceMode" defaultChecked={settings.maintenanceMode} className="h-5 w-5 accent-[#FF7A00]" /> Maintenance mode</label>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="indexingEnabled" defaultChecked={settings.indexingEnabled} className="h-5 w-5 accent-[#FF7A00]" /> Search-engine indexing</label>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="ageRestrictionEnabled" defaultChecked={settings.ageRestrictionEnabled} className="h-5 w-5 accent-[#FF7A00]" /> Age restriction</label>
      <div className="space-y-2">
        <Label>Age label</Label>
        <Input name="ageRestrictionLabel" defaultValue={settings.ageRestrictionLabel} />
      </div>
      <div className="space-y-2">
        <Label>Legal notice</Label>
        <Textarea name="legalNotice" defaultValue={settings.legalNotice} />
      </div>
      <div className="space-y-2">
        <Label>Privacy policy</Label>
        <Textarea name="privacyPolicy" defaultValue={settings.privacyPolicy} className="min-h-40" />
      </div>
      <div className="space-y-2">
        <Label>Terms</Label>
        <Textarea name="terms" defaultValue={settings.terms} className="min-h-40" />
      </div>
      <div className="space-y-2">
        <Label>Refund policy</Label>
        <Textarea name="refundPolicy" defaultValue={settings.refundPolicy} className="min-h-40" />
      </div>
      <p className="text-sm text-muted-foreground">
        Payment provider credentials stay in server environment variables. Current provider is configured via
        PAYMENT_PROVIDER.
      </p>
      <Button disabled={busy}>{busy ? "Saving..." : "Save settings"}</Button>
    </form>
  );
}
