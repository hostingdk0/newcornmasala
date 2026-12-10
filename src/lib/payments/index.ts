import { getEnv } from "@/lib/env";
import { sandboxProvider } from "@/lib/payments/sandbox";
import type { PaymentProvider } from "@/lib/payments/types";

const registry: Record<string, PaymentProvider> = {
  sandbox: sandboxProvider,
};

export function getPaymentProvider(id?: string): PaymentProvider {
  const env = getEnv();
  const key = id || env.paymentProvider;
  if (env.isProd && key === "sandbox") {
    throw new Error("Sandbox payments cannot run in production.");
  }
  const provider = registry[key];
  if (!provider) {
    throw new Error(
      `Payment provider "${key}" is not configured. Add an approved provider module under src/lib/payments.`,
    );
  }
  return provider;
}

export function registerPaymentProvider(provider: PaymentProvider) {
  registry[provider.id] = provider;
}
