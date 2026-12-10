import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { createJsonPrisma } from "@/lib/json-prisma";
import { isSupabaseConfigured } from "@/lib/supabase";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  pool?: Pool;
};

function isLoopbackDatabaseUrl(connectionString: string) {
  try {
    const { hostname } = new URL(connectionString);
    return hostname === "127.0.0.1" || hostname === "localhost" || hostname === "::1";
  } catch {
    return false;
  }
}

/** True when a real PostgreSQL URL is present (not Hostinger's placeholder). */
export function isPostgresEnabled(): boolean {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) return false;
  if (isLoopbackDatabaseUrl(connectionString) && process.env.NODE_ENV === "production") {
    return false;
  }
  return true;
}

/** Videos, settings, and admin CRUD can run on Postgres or Supabase Storage. */
export function isDatabaseEnabled(): boolean {
  return isPostgresEnabled() || isSupabaseConfigured();
}

export async function withDb<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  if (!isDatabaseEnabled()) return fallback;
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

function createPostgresClient() {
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

function createAppClient(): PrismaClient {
  if (isPostgresEnabled()) {
    return globalForPrisma.prisma ?? createPostgresClient();
  }
  if (isSupabaseConfigured()) {
    return createJsonPrisma();
  }
  return new Proxy({} as PrismaClient, {
    get(_target, prop) {
      if (prop === "then") return undefined;
      throw new Error("Database is not configured");
    },
  });
}

export const prisma: PrismaClient = createAppClient();

if (process.env.NODE_ENV !== "production" && isPostgresEnabled()) {
  globalForPrisma.prisma = prisma;
}
