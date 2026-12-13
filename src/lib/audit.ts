import { headers } from "next/headers";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { isDatabaseEnabled, prisma } from "@/lib/db";
import { clientIp } from "@/lib/rate-limit";

export async function writeAudit(input: {
  adminId?: string | null;
  action: string;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
}) {
  let ipHash: string | undefined;
  try {
    const h = await headers();
    const ip = clientIp(h);
    ipHash = createHash("sha256").update(ip).digest("hex").slice(0, 32);
  } catch {
    ipHash = undefined;
  }

  if (!isDatabaseEnabled()) return;

  const adminId = input.adminId && input.adminId !== "env-admin" ? input.adminId : null;
  try {
    await prisma.auditLog.create({
      data: {
        adminId,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        metadata: (input.metadata as Prisma.InputJsonValue | undefined) ?? undefined,
        ipHash,
      },
    });
  } catch (error) {
    console.error("Audit log write failed", error);
  }
}
