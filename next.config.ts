import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      { protocol: "http", hostname: "localhost" },
      { protocol: "http", hostname: "127.0.0.1" },
      { protocol: "https", hostname: "masalacorn.com" },
      { protocol: "https", hostname: "www.masalacorn.com" },
    ],
  },
  serverExternalPackages: [
    "@prisma/client",
    "bcryptjs",
    "@prisma/adapter-pg",
    "pg",
    "ffmpeg-static",
    "ffprobe-static",
    "qrcode",
  ],
  outputFileTracingIncludes: {
    "/*": [
      "./node_modules/ffmpeg-static/**/*",
      "./node_modules/ffprobe-static/**/*",
      "./content/demo-videos/**/*",
    ],
  },
  experimental: {
    proxyClientMaxBodySize: "512mb",
    serverActions: {
      bodySizeLimit: "512mb",
    },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
