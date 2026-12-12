"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { PasswordField } from "@/components/auth/password-field";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { BrandLogo } from "@/components/site/wordmark";
import { ModalPortal } from "@/components/ui/portal";

type Tab = "login" | "register";

type Props = {
  open: boolean;
  onClose: () => void;
  onAuthenticated: () => void;
};

export function AuthModal({ open, onClose, onAuthenticated }: Props) {
  const [tab, setTab] = useState<Tab>("login");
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
      const body =
        tab === "login"
          ? { username, password }
          : { username, password, confirmPassword };
      const res = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Authentication failed");
      if (Array.isArray(data.recoveryCodes) && data.recoveryCodes.length) {
        setRecoveryCodes(data.recoveryCodes);
        toast.success("Account created. Save your recovery codes.");
        return;
      }
      toast.success(tab === "login" ? "Logged in" : "Account created");
      onAuthenticated();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalPortal open={open} onClose={onClose} className="max-w-[380px]">
      <div className="relative w-full rounded-2xl bg-[#1C1C20] p-5 shadow-2xl">
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="absolute top-3 right-3 inline-flex h-8 w-8 min-h-0 items-center justify-center text-[#A1A1AA]"
        >
          <X className="h-4 w-4" />
        </button>
        <BrandLogo href={null} size="compact" className="mb-4 pr-8" imgClassName="max-w-[168px]" />
        {recoveryCodes ? (
          <div>
            <h2 className="pr-8 text-[18px] font-bold text-white">Save these recovery codes</h2>
            <p className="mt-2 text-[13px] text-[#A1A1AA]">
              Email recovery is not available. Each code can be used once if you forget your password.
            </p>
            <ul className="mt-4 grid grid-cols-2 gap-2 font-mono text-[13px] text-[#F4F4F5]">
              {recoveryCodes.map((code) => (
                <li key={code} className="rounded-md bg-[#09090B] px-2 py-2 text-center">
                  {code}
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={onAuthenticated}
              className="mt-5 flex h-11 w-full items-center justify-center rounded-lg bg-[#FF7A00] text-[14px] font-bold text-white"
            >
              Continue
            </button>
          </div>
        ) : (
          <>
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
                className="flex h-11 w-full items-center justify-center rounded-lg bg-[#FF7A00] text-[14px] font-bold text-white disabled:opacity-60"
              >
                {busy ? "Please wait…" : tab === "login" ? "Login" : "Create Account"}
              </button>
            </form>
          </>
        )}
      </div>
    </ModalPortal>
  );
}
