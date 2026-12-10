import { NextResponse } from "next/server";
import { isDatabaseEnabled } from "@/lib/db";
import { getAdminSession, getCustomerSession } from "@/lib/session";

export async function requireAdminApi() {
  const session = await getAdminSession();
  if (!session) {
    return { session: null, error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  return { session, error: null };
}

export async function requireCustomerApi() {
  const session = await getCustomerSession();
  if (!session) {
    return { session: null, error: NextResponse.json({ error: "Login required." }, { status: 401 }) };
  }
  return { session, error: null };
}

export function requireDatabase() {
  if (isDatabaseEnabled()) return null;
  return NextResponse.json(
    {
      error:
        "Storage is not connected. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, then rebuild.",
    },
    { status: 503 },
  );
}
