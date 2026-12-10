import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { getEnv } from "@/lib/env";

export const ADMIN_COOKIE = "mc_admin";
export const CUSTOMER_COOKIE = "mc_customer";
export const VISITOR_COOKIE = "mc_vid";

export type AdminSession = {
  sub: string;
  username: string;
  name: string;
  role: "admin";
};

export type CustomerSession = {
  sub: string;
  username: string;
  email?: string;
  role: "customer";
};

function secret() {
  return new TextEncoder().encode(getEnv().authSecret);
}

export async function signAdminSession(payload: AdminSession): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(secret());
}

export async function signCustomerSession(payload: CustomerSession): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(secret());
}

export async function readToken<T>(token: string): Promise<T | null> {
  try {
    const { payload } = await jwtVerify(token, secret());
    return payload as T;
  } catch {
    return null;
  }
}

export async function getAdminSession(): Promise<AdminSession | null> {
  const jar = await cookies();
  const token = jar.get(ADMIN_COOKIE)?.value;
  if (!token) return null;
  const session = await readToken<AdminSession>(token);
  if (!session || session.role !== "admin") return null;
  return session;
}

export async function getCustomerSession(): Promise<CustomerSession | null> {
  const jar = await cookies();
  const token = jar.get(CUSTOMER_COOKIE)?.value;
  if (!token) return null;
  const session = await readToken<CustomerSession & { email?: string }>(token);
  if (!session || session.role !== "customer") return null;
  return {
    sub: session.sub,
    username: session.username || session.email || "customer",
    email: session.email,
    role: "customer",
  };
}

export async function getOrCreateVisitorId(): Promise<string> {
  const jar = await cookies();
  const existing = jar.get(VISITOR_COOKIE)?.value;
  if (existing && existing.length >= 16) return existing;
  return "anonymous";
}

export function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: getEnv().isProd,
    path: "/",
    maxAge,
  };
}

export async function customerAuthCookie(
  customer: { id: string; username: string; email?: string | null },
) {
  return signCustomerSession({
    sub: customer.id,
    username: customer.username,
    email: customer.email || undefined,
    role: "customer",
  });
}
