"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Input } from "@/components/ui/input";
import { PasswordField } from "@/components/auth/password-field";
import { toast } from "sonner";
import { BrandLogo } from "@/components/site/wordmark";

export function AccountLoginForm() {
  const search = useSearchParams();
  const next = search?.get("next") || "/account";
  const [tab, setTab] = useState<"login" | "register">(
    search?.get("tab") === "register" ? "register" : "login",
  );
  const [busy, setBusy] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const path = tab === "login" ? "/api/auth/login" : "/api/auth/register";
      const res = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          tab === "login" ? { username, password } : { username, password, confirmPassword },
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Authentication failed");
      if (Array.isArray(data.recoveryCodes) && data.recoveryCodes.length) {
        setRecoveryCodes(data.recoveryCodes);
        return;
      }
      window.location.href = next;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  }

  if (recoveryCodes) {
    return (
      <div className="mx-auto max-w-md rounded-2xl bg-[#1C1C20] p-6">
        <h1 className="text-xl font-bold">Save these recovery codes</h1>
        <p className="mt-2 text-sm text-[#A1A1AA]">
          Store them somewhere safe. Each code can be used once.
        </p>
        <ul className="mt-4 grid grid-cols-2 gap-2 font-mono text-sm">
          {recoveryCodes.map((code) => (
            <li key={code} className="rounded-md bg-[#09090B] px-2 py-2 text-center">
              {code}
            </li>
          ))}
        </ul>
        <a
          href={next}
          className="mt-5 flex h-11 items-center justify-center rounded-lg bg-[#FF7A00] font-bold text-white"
        >
          Continue
        </a>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md rounded-2xl bg-[#1C1C20] p-6">
      <BrandLogo href="/" size="auth" className="mb-5 justify-center" imgClassName="max-w-[220px]" />
      <div className="mb-4 flex gap-2 border-b border-[#2C2C30]">
        <button
          type="button"
          onClick={() => setTab("login")}
          className={`h-10 px-3 text-sm font-medium ${tab === "login" ? "border-b-2 border-[#FF7A00] text-white" : "text-[#A1A1AA]"}`}
        >
          Login
        </button>
        <button
          type="button"
          onClick={() => setTab("register")}
          className={`h-10 px-3 text-sm font-medium ${tab === "register" ? "border-b-2 border-[#FF7A00] text-white" : "text-[#A1A1AA]"}`}
        >
          Create Account
        </button>
      </div>
      <form onSubmit={submit} className="space-y-3">
        <Input
          placeholder="Username"
          autoComplete="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          required
        />
        <PasswordField
          value={password}
          onChange={setPassword}
          autoComplete={tab === "login" ? "current-password" : "new-password"}
          required
        />
        {tab === "register" ? (
          <PasswordField
            value={confirmPassword}
            onChange={setConfirmPassword}
            placeholder="Confirm password"
            autoComplete="new-password"
            required
          />
        ) : null}
        <button
          type="submit"
          disabled={busy}
          className="flex h-11 w-full items-center justify-center rounded-lg bg-[#FF7A00] text-sm font-bold text-white disabled:opacity-60"
        >
          {busy ? "Please wait…" : tab === "login" ? "Login" : "Create Account"}
        </button>
      </form>
      <p className="mt-4 text-center text-sm text-[#A1A1AA]">
        Lost access?{" "}
        <Link href="/account/recover" className="text-[#FF7A00]">
          Use a recovery code
        </Link>
      </p>
    </div>
  );
}
