import { prisma } from "@/lib/db";
import { DEFAULT_POLICIES } from "@/lib/legal-defaults";

export async function getSettings() {
  const existing = await prisma.websiteSettings.findUnique({
    where: { id: "default" },
  });
  if (existing) return existing;
  return prisma.websiteSettings.create({
    data: {
      id: "default",
      ...DEFAULT_POLICIES,
    },
  });
}

export { DEFAULT_POLICIES } from "@/lib/legal-defaults";
