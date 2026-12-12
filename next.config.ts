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
  async headers() {
    return [
      {
        source: "/admin/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/admin/" },
        ],
      },
      {
        source: "/admin/manifest.webmanifest",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
      {
        source: "/api/media/:path*",
        headers: [
          { key: "Accept-Ranges", value: "bytes" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Cache-Control", value: "public, max-age=3600, no-transform" },
        ],
      },
    ];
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
