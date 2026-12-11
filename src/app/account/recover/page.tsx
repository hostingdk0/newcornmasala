"use client";

import { useState } from "react";
import Link from "next/link";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { BrandLogo } from "@/components/site/wordmark";

export default function RecoverPage() {
  const [username, setUsername] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/auth/recover", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, code }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Recovery failed");
      window.location.href = "/account";
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Recovery failed");
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md rounded-2xl bg-[#1C1C20] p-6">
      <BrandLogo href="/" size="auth" className="mb-5 justify-center" imgClassName="max-w-[220px]" />
      <h1 className="text-xl font-bold">Account recovery</h1>
      <p className="mt-2 text-sm text-[#A1A1AA]">
        Enter your username and one unused recovery code. Email and mobile recovery are not available.
      </p>
      <form onSubmit={submit} className="mt-4 space-y-3">
        <Input
          placeholder="Username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          required
        />
        <Input
          placeholder="Recovery code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          required
        />
        <button
          type="submit"
          disabled={busy}
          className="flex h-11 w-full items-center justify-center rounded-lg bg-[#FF7A00] text-sm font-bold text-white disabled:opacity-60"
        >
          {busy ? "Checking…" : "Restore account"}
        </button>
      </form>
      <p className="mt-4 text-center text-sm text-[#A1A1AA]">
        <Link href="/account/login" className="text-[#FF7A00]">
          Back to login
        </Link>
      </p>
    </div>
  );
}
