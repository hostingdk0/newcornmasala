import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const nextBin = require.resolve("next/dist/bin/next");
const port = process.env.PORT || process.env.APP_PORT || "3000";
const hostname = process.env.HOST || "0.0.0.0";

const child = spawn(
  process.execPath,
  [nextBin, "start", "--hostname", hostname, "--port", String(port)],
  { stdio: "inherit", env: process.env },
);

child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});
