import { Suspense } from "react";
import { AccountLoginForm } from "./form";

export default function AccountLoginPage() {
  return (
    <Suspense fallback={<p className="text-sm text-[#A1A1AA]">Loading…</p>}>
      <AccountLoginForm />
    </Suspense>
  );
}
