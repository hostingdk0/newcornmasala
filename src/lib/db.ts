import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  pool?: Pool;
};

/** Public pages can render without Postgres. Hostinger has no PostgreSQL. */
export function isDatabaseEnabled(): boolean {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) return false;
  try {
    const { hostname } = new URL(connectionString);
    const loopback =
      hostname === "127.0.0.1" || hostname === "localhost" || hostname === "::1";
    if (loopback && process.env.NODE_ENV === "production") return false;
    return true;
  } catch {
    return false;
  }
}

function createClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }
  const pool =
    globalForPrisma.pool ??
    new Pool({
      connectionString,
    });
  if (process.env.NODE_ENV !== "production") {
    globalForPrisma.pool = pool;
  }
  return new PrismaClient({ adapter: new PrismaPg(pool) });
}

export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
