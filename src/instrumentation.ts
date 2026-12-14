export async function register() {
  if (process.env.NEXT_RUNTIME === "edge") return;
  // Do not await media repair or other heavy work here. Hostinger returns 403 if
  // the Node process is not listening promptly after deploy.
  setTimeout(() => {
    void runStartupMaintenance();
  }, 10_000);
}

async function runStartupMaintenance() {
  try {
    const { isDatabaseEnabled } = await import("@/lib/db");
    if (!isDatabaseEnabled()) return;
    const { purgeDemoContent } = await import("@/lib/purge-demo");
    await purgeDemoContent();
  } catch (error) {
    console.warn("Startup maintenance skipped", error);
  }
}
