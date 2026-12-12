import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { DEFAULT_POLICIES } from "../src/lib/legal-defaults";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

async function main() {
  const username = (process.env.ADMIN_USERNAME || "admin").trim().toLowerCase();
  const email = `${username}@masalacorn.com`;
  const password = process.env.ADMIN_PASSWORD || "Root@Admin@1234";
  const passwordHash = await bcrypt.hash(password, 12);

  await prisma.adminUser.upsert({
    where: { email },
    update: { passwordHash, name: process.env.ADMIN_NAME || "MasalaCorn Admin" },
    create: {
      email,
      name: process.env.ADMIN_NAME || "MasalaCorn Admin",
      passwordHash,
    },
  });

  await prisma.websiteSettings.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default", ...DEFAULT_POLICIES },
  });

  await prisma.appSequence.upsert({
    where: { name: "video_public_id" },
    update: {},
    create: { name: "video_public_id", value: 1000 },
  });

  console.log("Seed complete (admin account only). Demo videos and categories are not created.");
  console.log(`Admin login: ${email}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
