export function processingLabel(status: string, stage?: string | null) {
  if (status === "PENDING" || status === "UPLOADING") return "Queued";
  if (status === "PROCESSING") {
    if (stage === "probe") return "Reading video";
    if (stage === "preview") return "Generating preview";
    if (stage === "thumbnails") return "Generating thumbnails";
    if (stage === "verify") return "Verifying assets";
    return "Processing";
  }
  if (status === "READY") return "Ready";
  if (status === "FAILED") {
    if (stage === "preview") return "Preview failed";
    if (stage === "thumbnails") return "Thumbnail failed";
    if (stage === "probe") return "Could not read video";
    if (stage === "verify") return "Asset verification failed";
    return "Failed";
  }
  return status;
}
