import { NextRequest, NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/admin-api";
import { createAdminUpload, statusAdminUpload } from "@/lib/admin-upload-session";
import { getEnv } from "@/lib/env";

export async function POST(request: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;
  const body = (await request.json().catch(() => null)) as
    | { filename?: string; size?: number; mimeType?: string; resumeId?: string }
    | null;
  const size = Number(body?.size || 0);
  const env = getEnv();
  if (!body?.filename || !Number.isFinite(size) || size < 1) {
    return NextResponse.json({ error: "Invalid upload." }, { status: 400 });
  }
  if (size > env.maxVideoBytes) {
    return NextResponse.json({ error: "Video exceeds the maximum file size." }, { status: 400 });
  }
  if (body.resumeId) {
    try {
      const existing = await statusAdminUpload(body.resumeId, auth.session!.sub);
      if (existing.size === size) {
        return NextResponse.json(existing);
      }
    } catch {
      // Start a new session if the previous chunked upload expired.
    }
  }
  const session = await createAdminUpload({
    filename: body.filename,
    size,
    mimeType: body.mimeType || "video/mp4",
    adminId: auth.session!.sub,
  });
  return NextResponse.json(session);
}
