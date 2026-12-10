export function processingLabel(status: string) {
  if (status === "PENDING" || status === "UPLOADING") return "Queued";
  if (status === "PROCESSING") return "Processing";
  if (status === "READY") return "Ready";
  if (status === "FAILED") return "Failed";
  return status;
}
