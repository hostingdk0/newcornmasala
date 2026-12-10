"use client";

import { useState } from "react";
import { PasswordField } from "@/components/auth/password-field";
import { toast } from "sonner";

export default function ChangePasswordPage() {
  const [busy, setBusy] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/auth/password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ currentPassword, password, confirmPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not change password");
      toast.success("Password updated");
      setCurrentPassword("");
      setPassword("");
      setConfirmPassword("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not change password");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md rounded-2xl bg-[#1C1C20] p-6">
      <h1 className="text-xl font-bold">Change Password</h1>
      <form onSubmit={submit} className="mt-4 space-y-3">
        <PasswordField
          value={currentPassword}
          onChange={setCurrentPassword}
          placeholder="Current password"
          autoComplete="current-password"
          required
        />
        <PasswordField
          value={password}
          onChange={setPassword}
          placeholder="New password"
          autoComplete="new-password"
          required
        />
        <PasswordField
          value={confirmPassword}
          onChange={setConfirmPassword}
          placeholder="Confirm new password"
          autoComplete="new-password"
          required
        />
        <button
          type="submit"
          disabled={busy}
          className="flex h-11 w-full items-center justify-center rounded-lg bg-[#FF7A00] text-sm font-bold text-white disabled:opacity-60"
        >
          {busy ? "Saving…" : "Update password"}
        </button>
      </form>
    </div>
  );
}
