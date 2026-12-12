export async function register() {
  if (process.env.NEXT_RUNTIME === "edge") return;
  try {
    const { isDatabaseEnabled } = await import("@/lib/db");
    if (!isDatabaseEnabled()) return;
    const { purgeDemoContent } = await import("@/lib/purge-demo");
    await purgeDemoContent();
    const { repairMissingThumbnails } = await import("@/lib/video-process");
    await repairMissingThumbnails();
  } catch (error) {
    console.warn("Demo purge skipped", error);
  }
}
