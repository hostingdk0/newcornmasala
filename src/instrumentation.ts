export async function register() {
  if (process.env.NEXT_RUNTIME === "edge") return;
  const { ensureDemoVideos } = await import("@/lib/ensure-demo-videos");
  await ensureDemoVideos();
}
