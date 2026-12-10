import { NextResponse } from "next/server";
import { getCustomerSession } from "@/lib/session";

export async function GET() {
  const session = await getCustomerSession();
  if (!session) return NextResponse.json({ loggedIn: false });
  return NextResponse.json({
    loggedIn: true,
    username: session.username,
  });
}
