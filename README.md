# MasalaCorn

Premium pay-per-video platform for [masalacorn.com](https://masalacorn.com). Visitors watch a short **independent preview** file, then unlock the original through a verified payment.

This repository is a working Next.js application: public video pages, admin dashboard, PostgreSQL, private object storage, FFmpeg processing, and a modular payment layer with a development-only sandbox.

## Stack

- Next.js App Router, TypeScript, Tailwind CSS, shadcn-style UI, Lucide
- PostgreSQL + Prisma
- HTTP-only admin sessions (jose + bcrypt)
- Local filesystem storage or S3-compatible private buckets
- FFmpeg preview and thumbnail generation
- Sandbox payment provider (blocked in production)

## Local setup

### Requirements

- Node.js 20+
- PostgreSQL 16+ (this project can start a **local cluster on port 5433** if PostgreSQL 18 is installed at `C:\Program Files\PostgreSQL\18`)
- FFmpeg and ffprobe on `PATH`

Docker is optional. `docker-compose.yml` provides Postgres 16 and MinIO if you prefer containers.

### Commands

```bash
cp .env.example .env.local
# generate AUTH_SECRET, MEDIA_SIGNING_SECRET, PAYMENT_WEBHOOK_SECRET
npm install
npm run db:start
npx prisma migrate dev --name init
npx prisma db seed
npm run dev
```

The dev server listens on **http://localhost:3001** (port 3000 is often already in use). Open:

- [http://localhost:3001](http://localhost:3001)
- [http://localhost:3001/1000](http://localhost:3001/1000)
- [http://localhost:3001/admin/login](http://localhost:3001/admin/login)

Seeded admin (change immediately):

- Email: `admin@masalacorn.com`
- Password: value of `ADMIN_PASSWORD` in `.env.local` (default in local seed: `MasalaCorn!admin`)

Sample public videos:

- [http://localhost:3000/1000](http://localhost:3000/1000)
- [http://localhost:3000/1001](http://localhost:3000/1001)
- [http://localhost:3000/1123](http://localhost:3000/1123)

Admin: [http://localhost:3000/admin/login](http://localhost:3000/admin/login)

## Environment variables

See `.env.example`. Important keys:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection |
| `AUTH_SECRET` | Admin/customer session signing |
| `MEDIA_SIGNING_SECRET` | Signed media URLs |
| `PAYMENT_WEBHOOK_SECRET` | Webhook HMAC |
| `PAYMENT_PROVIDER` | `sandbox` locally. **Must not be sandbox in production.** |
| `STORAGE_DRIVER` | `local` or `s3` |
| `S3_*` | S3-compatible private storage |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Seed / `npm run admin:create` |

## How access control works

- Numeric URLs (`/1000`) are public metadata + **preview asset only**.
- Original files live in private storage. The player never receives the full file until a `PurchaseEntitlement` exists for the customer session.
- `/api/videos/:id/download` and original media URLs are signed and checked on the server.
- Frontend “payment success” messages cannot unlock a video.

Downloading, screen recording, and redistribution cannot be completely prevented.

## Payments

`src/lib/payments` is a provider interface:

- `createPayment`
- `verifyWebhook`
- server-side price from the database
- idempotent webhook processing
- statuses: pending, successful, failed, refunded

To add a live Indian payment provider, implement `PaymentProvider` and register it in `src/lib/payments/index.ts`. Keep merchant secrets in environment variables.

The sandbox checkout at `/checkout/sandbox` is labelled as development-only and throws if `NODE_ENV=production`.

## Video processing

After upload, FFmpeg:

1. Probes duration
2. Cuts an independent preview MP4 (`previewStart` + `previewDuration`, default 5s)
3. Generates a JPEG thumbnail unless one was uploaded

Processing status and progress appear on `/admin/videos`.

## Storage

- Local driver writes to `./storage/private` and `./storage/public`
- S3 driver uses `@aws-sdk/client-s3` (MinIO, AWS, R2, etc.)
- Signed URLs expire (`MEDIA_URL_TTL_SECONDS`, default 120s for originals)

## Database backups

```bash
# project-local cluster on 5433
& "C:\Program Files\PostgreSQL\18\bin\pg_dump.exe" -h 127.0.0.1 -p 5433 -U masalacorn -d masalacorn -F c -f backup.dump

# restore
& "C:\Program Files\PostgreSQL\18\bin\pg_restore.exe" -h 127.0.0.1 -p 5433 -U masalacorn -d masalacorn -c backup.dump
```

On Docker Compose, dump from the `postgres` service.

## Production notes

1. Set `NODE_ENV=production` and a real `PAYMENT_PROVIDER`.
2. Point `DATABASE_URL` at a managed PostgreSQL instance.
3. Set `STORAGE_DRIVER=s3` with a private bucket.
4. Use HTTPS, strong secrets, and rotate `ADMIN_PASSWORD`.
5. Install FFmpeg on the worker that processes uploads (see `Dockerfile`).
6. Disable search indexing of `/admin` (already in `robots.ts`).

`Dockerfile` includes FFmpeg for container deploys. Next.js on Vercel cannot run long FFmpeg jobs in the default serverless runtime; use a worker, container, or host with FFmpeg for production processing.
