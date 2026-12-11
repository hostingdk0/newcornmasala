function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function getEnv() {
  const nodeEnv = process.env.NODE_ENV || "development";
  const paymentProvider = process.env.PAYMENT_PROVIDER || "sandbox";

  return {
    nodeEnv,
    isProd: nodeEnv === "production",
    appUrl: process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
    databaseUrl: process.env.DATABASE_URL || "",
    authSecret: required("AUTH_SECRET"),
    mediaSigningSecret: required("MEDIA_SIGNING_SECRET"),
    paymentWebhookSecret: required("PAYMENT_WEBHOOK_SECRET"),
    paymentProvider,
    /** Merchant VPA for payable UPI QR. Override with MERCHANT_UPI_ID. */
    merchantUpiId: (process.env.MERCHANT_UPI_ID || "samanta007@fam").trim(),
    merchantUpiName:
      (process.env.MERCHANT_UPI_NAME || process.env.NEXT_PUBLIC_SITE_NAME || "MasalaCorn").trim(),
    storageDriver: (process.env.STORAGE_DRIVER || "local") as "local" | "s3" | "supabase",
    supabaseUrl: process.env.SUPABASE_URL || "",
    supabaseServiceRoleKey:
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || "",
    storageLocalDir: process.env.STORAGE_LOCAL_DIR || "./storage",
    s3: {
      endpoint: process.env.S3_ENDPOINT || "",
      region: process.env.S3_REGION || "auto",
      bucket: process.env.S3_BUCKET || "masalacorn-private",
      accessKeyId: process.env.S3_ACCESS_KEY_ID || "",
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || "",
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
    },
    ffmpegPath: process.env.FFMPEG_PATH || "ffmpeg",
    ffprobePath: process.env.FFPROBE_PATH || "ffprobe",
    mediaTtlSeconds: Number(process.env.MEDIA_URL_TTL_SECONDS || 120),
    maxVideoBytes: Number(process.env.MAX_VIDEO_BYTES || 2147483648),
    maxImageBytes: Number(process.env.MAX_IMAGE_BYTES || 10485760),
  };
}
