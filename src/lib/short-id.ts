import { prisma } from "@/lib/db";

const START_ID = 1000;

export async function allocatePublicId(preferred?: number | null): Promise<number> {
  return prisma.$transaction(async (tx) => {
    if (preferred != null) {
      if (!Number.isInteger(preferred) || preferred < START_ID) {
        throw new Error(`Public ID must be an integer of ${START_ID} or higher.`);
      }
      const existing = await tx.shortIdLedger.findUnique({
        where: { publicId: preferred },
      });
      if (existing) {
        throw new Error(`Public ID ${preferred} is already used or reserved.`);
      }
      await tx.shortIdLedger.create({ data: { publicId: preferred } });
      const seq = await tx.appSequence.upsert({
        where: { name: "video_public_id" },
        create: { name: "video_public_id", value: preferred + 1 },
        update: {},
      });
      if (preferred >= seq.value) {
        await tx.appSequence.update({
          where: { name: "video_public_id" },
          data: { value: preferred + 1 },
        });
      }
      return preferred;
    }

    const seq = await tx.appSequence.upsert({
      where: { name: "video_public_id" },
      create: { name: "video_public_id", value: START_ID },
      update: {},
    });

    let candidate = seq.value;
    for (let i = 0; i < 10000; i += 1) {
      const taken = await tx.shortIdLedger.findUnique({
        where: { publicId: candidate },
      });
      if (!taken) {
        await tx.shortIdLedger.create({ data: { publicId: candidate } });
        await tx.appSequence.update({
          where: { name: "video_public_id" },
          data: { value: candidate + 1 },
        });
        return candidate;
      }
      candidate += 1;
    }
    throw new Error("Unable to allocate a public video ID.");
  });
}

export async function bindPublicId(publicId: number, videoId: string) {
  await prisma.shortIdLedger.upsert({
    where: { publicId },
    update: { videoId },
    create: { publicId, videoId },
  });
}

export async function releaseVideoFromPublicId(publicId: number) {
  await prisma.shortIdLedger.update({
    where: { publicId },
    data: { videoId: null },
  });
}

export async function peekNextPublicId(): Promise<number> {
  const seq = await prisma.appSequence.findUnique({ where: { name: "video_public_id" } });
  let candidate = seq?.value ?? START_ID;
  for (let i = 0; i < 10000; i += 1) {
    const taken = await prisma.shortIdLedger.findUnique({ where: { publicId: candidate } });
    if (!taken) return candidate;
    candidate += 1;
  }
  return candidate;
}

export function parsePublicId(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < START_ID) return null;
  return n;
}
