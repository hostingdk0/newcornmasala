"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

export function RecoverForm() {
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [devToken, setDevToken] = useState("");

  async function requestToken(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/recover", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const data = await res.json();
    if (data.devToken) {
      setDevToken(data.devToken);
      setToken(data.devToken);
    }
    toast.success(data.message || "Check your email.");
  }

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/recover", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, token }),
    });
    if (!res.ok) {
      toast.error("Could not restore purchases");
      return;
    }
    toast.success("Purchases restored on this device.");
    window.location.href = "/";
  }

  return (
    <div className="mt-4 space-y-4">
      <form onSubmit={requestToken} className="space-y-3">
        <Input type="email" required placeholder="Purchase email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Button type="submit" variant="secondary" className="w-full">Send recovery token</Button>
      </form>
      {devToken ? <p className="text-xs text-amber-400">Development token: {devToken}</p> : null}
      <form onSubmit={confirm} className="space-y-3">
        <Input placeholder="Recovery token" value={token} onChange={(e) => setToken(e.target.value)} />
        <Button type="submit" className="w-full">Restore purchases</Button>
      </form>
    </div>
  );
}
