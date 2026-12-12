export function mimeFromKey(key: string, fallback = "application/octet-stream") {
  const ext = key.split(".").pop()?.toLowerCase() || "";
  if (ext === "mp4" || ext === "m4v" || ext === "mov") return "video/mp4";
  if (ext === "webm") return "video/webm";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  return fallback;
}
