# Payment provider integration

MasalaCorn never unlocks a video from a browser message, screenshot, or unverified reference.

## Contract

Implement `PaymentProvider` in `src/lib/payments/types.ts`:

1. `createPayment` — receive server-side `amountPaise` and `orderReference`. Return a `providerRef` and redirect URL.
2. `verifyWebhook` — verify the provider signature, then return status, amount, order reference, and an idempotency key.
3. Register the module in `src/lib/payments/index.ts`.
4. Set `PAYMENT_PROVIDER` to that id. Keep API keys in environment variables only.

`processVerifiedPayment` compares the webhook amount to the stored order amount, is idempotent, creates a `PurchaseEntitlement`, and writes an audit log.

## Production

`PAYMENT_PROVIDER=sandbox` throws when `NODE_ENV=production`.
