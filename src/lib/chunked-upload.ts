"use client";

const CHUNK = 1024 * 1024;

export type ChunkProgress = {
  percent: number;
  loaded: number;
  total: number;
  speedBps: number;
  etaSec: number;
};

export async function uploadFileInChunks(
  file: File,
  onProgress: (state: ChunkProgress) => void,
  signal?: AbortSignal,
  resumeId?: string | null,
) {
  const init = await fetch("/api/admin/uploads", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      filename: file.name,
      size: file.size,
      mimeType: file.type || "video/mp4",
      resumeId: resumeId || undefined,
    }),
    signal,
  });
  const created = (await init.json()) as { id?: string; received?: number; error?: string };
  if (!init.ok || !created.id) throw new Error(created.error || "Could not start upload.");

  let offset = created.received || 0;
  let lastTime = Date.now();
  let lastLoaded = offset;

  while (offset < file.size) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const end = Math.min(offset + CHUNK, file.size);
    const blob = file.slice(offset, end);
    const res = await fetch(`/api/admin/uploads/${created.id}`, {
      method: "PUT",
      headers: {
        "Content-Range": `bytes ${offset}-${end - 1}/${file.size}`,
        "Content-Type": "application/octet-stream",
      },
      body: blob,
      signal,
    });
    const data = (await res.json()) as { received?: number; error?: string };
    if (res.status === 409 && typeof data.received === "number") {
      offset = data.received;
      continue;
    }
    if (!res.ok) throw new Error(data.error || "Chunk upload failed.");
    offset = data.received ?? end;
    const now = Date.now();
    const dt = Math.max((now - lastTime) / 1000, 0.2);
    const speedBps = (offset - lastLoaded) / dt;
    lastLoaded = offset;
    lastTime = now;
    const remaining = file.size - offset;
    onProgress({
      percent: Math.round((offset / file.size) * 100),
      loaded: offset,
      total: file.size,
      speedBps,
      etaSec: speedBps > 0 ? remaining / speedBps : 0,
    });
  }

  return created.id;
}
