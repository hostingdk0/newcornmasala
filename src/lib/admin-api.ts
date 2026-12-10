import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/session";

export async function requireAdminApi() {
  const session = await getAdminSession();
  if (!session) {
    return { session: null, error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  return { session, error: null };
}
