import { NextRequest, NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/admin-api";
import { statusAdminUpload, writeAdminUploadChunk } from "@/lib/admin-upload-session";

export const maxDuration = 300;

function parseRange(header: string | null, fallbackSize: number) {
  if (!header) return null;
  const match = /^bytes (\d+)-(\d+)\/(\d+|\*)$/i.exec(header.trim());
  if (!match) return null;
  return {
    start: Number(match[1]),
    end: Number(match[2]),
    total: match[3] === "*" ? fallbackSize : Number(match[3]),
  };
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;
  const { id } = await context.params;
  try {
    const status = await statusAdminUpload(id, auth.session!.sub);
    return NextResponse.json(status);
  } catch {
    return NextResponse.json({ error: "Upload not found." }, { status: 404 });
  }
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;
  const { id } = await context.params;
  const buf = Buffer.from(await request.arrayBuffer());
  const range = parseRange(request.headers.get("content-range"), buf.length);
  if (!range) {
    return NextResponse.json({ error: "Content-Range is required." }, { status: 400 });
  }
  try {
    const result = await writeAdminUploadChunk({
      id,
      adminId: auth.session!.sub,
      start: range.start,
      body: buf,
      total: range.total,
    });
    if (!result.ok) {
      return NextResponse.json(result, { status: 409 });
    }
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Chunk failed." },
      { status: 400 },
    );
  }
}
