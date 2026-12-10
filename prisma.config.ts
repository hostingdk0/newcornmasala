import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // prisma generate only needs a URL shape; Hostinger builds have no .env.
    url: process.env.DATABASE_URL || "postgresql://127.0.0.1:5432/masalacorn",
  },
});
