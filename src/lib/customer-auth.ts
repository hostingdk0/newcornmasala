import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/auth";

export const USERNAME_PATTERN = /^[a-zA-Z0-9_]{3,32}$/;

export function normalizeUsername(value: string) {
  return value.trim().toLowerCase();
}

export function hashRecoveryCode(code: string) {
  return createHash("sha256").update(code.trim().toUpperCase()).digest("hex");
}

export function generateRecoveryCodes(count = 8) {
  const codes: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const raw = randomBytes(4).toString("hex").toUpperCase();
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4)}`);
  }
  return codes;
}

export async function findCustomerByUsername(username: string) {
  const key = normalizeUsername(username);
  return prisma.customer.findFirst({
    where: { username: key },
  });
}

export async function createCustomerAccount(input: { username: string; password: string }) {
  const username = normalizeUsername(input.username);
  if (!USERNAME_PATTERN.test(username)) {
    throw new Error("Username must be 3–32 letters, numbers, or underscores.");
  }
  if (input.password.length < 8) {
    throw new Error("Password must be at least 8 characters.");
  }
  const existing = await prisma.customer.findFirst({
    where: { username },
  });
  if (existing) throw new Error("That username is already taken.");
  const codes = generateRecoveryCodes();
  const customer = await prisma.customer.create({
    data: {
      username,
      passwordHash: await hashPassword(input.password),
      recoveryCodesHash: JSON.stringify(codes.map(hashRecoveryCode)),
    },
  });
  return { customer, recoveryCodes: codes };
}

export async function authenticateCustomer(username: string, password: string) {
  const customer = await findCustomerByUsername(username);
  if (!customer?.passwordHash) return null;
  const ok = await verifyPassword(password, customer.passwordHash);
  if (!ok) return null;
  return customer;
}

export async function consumeRecoveryCode(username: string, code: string) {
  const customer = await findCustomerByUsername(username);
  if (!customer?.recoveryCodesHash) return null;
  let hashes: string[] = [];
  try {
    hashes = JSON.parse(customer.recoveryCodesHash) as string[];
  } catch {
    return null;
  }
  const incoming = hashRecoveryCode(code);
  const idx = hashes.findIndex((h) => {
    const a = Buffer.from(h);
    const b = Buffer.from(incoming);
    return a.length === b.length && timingSafeEqual(a, b);
  });
  if (idx < 0) return null;
  hashes.splice(idx, 1);
  await prisma.customer.update({
    where: { id: customer.id },
    data: { recoveryCodesHash: JSON.stringify(hashes) },
  });
  return customer;
}
