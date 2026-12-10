import { redirect } from "next/navigation";
import { timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import { isDatabaseEnabled, prisma } from "@/lib/db";
import { getAdminSession, type AdminSession } from "@/lib/session";
import { writeAudit } from "@/lib/audit";

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function requireAdmin(): Promise<AdminSession> {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");
  return session;
}

function secretEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function envAdminCredentials() {
  return {
    username: (process.env.ADMIN_USERNAME || "admin").trim(),
    password: process.env.ADMIN_PASSWORD || "Root@Admin@1234",
    name: process.env.ADMIN_NAME || "MasalaCorn Admin",
  };
}

export async function authenticateAdmin(username: string, password: string) {
  const inputUser = username.trim();
  const env = envAdminCredentials();

  if (
    secretEqual(inputUser.toLowerCase(), env.username.toLowerCase()) &&
    secretEqual(password, env.password)
  ) {
    try {
      await writeAudit({
        action: "LOGIN",
        entityType: "AdminUser",
        entityId: "env-admin",
      });
    } catch {
      // Audit is optional when Postgres is empty or unreachable.
    }
    return {
      id: "env-admin",
      username: env.username,
      name: env.name,
    };
  }

  if (!isDatabaseEnabled()) return null;

  try {
    const admin = await prisma.adminUser.findFirst({
      where: {
        OR: [
          { email: inputUser.toLowerCase() },
          { email: `${inputUser.toLowerCase()}@masalacorn.com` },
        ],
      },
    });
    if (!admin) return null;
    const ok = await verifyPassword(password, admin.passwordHash);
    if (!ok) return null;
    await prisma.adminUser.update({
      where: { id: admin.id },
      data: { lastLoginAt: new Date() },
    });
    await writeAudit({
      adminId: admin.id,
      action: "LOGIN",
      entityType: "AdminUser",
      entityId: admin.id,
    });
    return {
      id: admin.id,
      username: inputUser,
      name: admin.name,
    };
  } catch {
    return null;
  }
}
