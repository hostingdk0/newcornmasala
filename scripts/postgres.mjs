import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const DATA = path.join(ROOT, "data", "postgres");
const LOG = path.join(ROOT, "data", "postgres.log");
const PORT = process.env.MASALACORN_PG_PORT || "5433";
const USER = "masalacorn";
const DB = "masalacorn";

function pgBin() {
  if (process.env.POSTGRES_BIN) return process.env.POSTGRES_BIN;
  const win = "C:\\Program Files\\PostgreSQL\\18\\bin";
  if (fs.existsSync(win)) return win;
  const win17 = "C:\\Program Files\\PostgreSQL\\17\\bin";
  if (fs.existsSync(win17)) return win17;
  return "";
}

function exe(name) {
  const dir = pgBin();
  if (!dir) {
    throw new Error(
      "PostgreSQL binaries not found. Install PostgreSQL 16+ or set POSTGRES_BIN. Docker Compose is also supported.",
    );
  }
  const file = process.platform === "win32" ? `${name}.exe` : name;
  return path.join(dir, file);
}

function run(binName, args, extra = {}) {
  execFileSync(exe(binName), args, {
    stdio: "inherit",
    env: { ...process.env, PGUSER: USER, PGHOST: "127.0.0.1", PGPORT: PORT },
    ...extra,
  });
}

function isReady() {
  try {
    execFileSync(
      exe("pg_isready"),
      ["-h", "127.0.0.1", "-p", PORT, "-U", USER, "-d", DB],
      { stdio: "ignore" },
    );
    return true;
  } catch {
    return false;
  }
}

function initIfNeeded() {
  fs.mkdirSync(path.join(ROOT, "data"), { recursive: true });
  if (fs.existsSync(path.join(DATA, "PG_VERSION"))) return;
  console.log("Initializing local PostgreSQL cluster...");
  run("initdb", [
    "-D",
    DATA,
    "-U",
    USER,
    "-A",
    "trust",
    "-E",
    "UTF8",
    "--locale=C",
  ]);
}

function start() {
  initIfNeeded();
  if (isReady()) {
    console.log(`PostgreSQL already running on port ${PORT}`);
    return;
  }
  console.log(`Starting PostgreSQL on port ${PORT}...`);
  const child = spawn(
    exe("pg_ctl"),
    ["-D", DATA, "-l", LOG, "-o", `-p ${PORT}`, "start"],
    { stdio: "inherit", windowsHide: true },
  );
  child.on("exit", (code) => {
    if (code && code !== 0) {
      console.error("pg_ctl start failed with code", code);
      process.exit(code);
    }
  });
  for (let i = 0; i < 30; i++) {
    try {
      execFileSync(exe("pg_isready"), ["-h", "127.0.0.1", "-p", PORT, "-U", USER], {
        stdio: "ignore",
      });
      break;
    } catch {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
    }
  }
  try {
    execFileSync(exe("createdb"), ["-h", "127.0.0.1", "-p", PORT, "-U", USER, DB], {
      stdio: "ignore",
    });
    console.log(`Created database ${DB}`);
  } catch {
    // already exists
  }
  console.log(`PostgreSQL ready at postgresql://${USER}@127.0.0.1:${PORT}/${DB}`);
}

function stop() {
  if (!fs.existsSync(path.join(DATA, "PG_VERSION"))) return;
  try {
    run("pg_ctl", ["-D", DATA, "stop", "-m", "fast"]);
  } catch {
    // not running
  }
}

const cmd = process.argv[2] || "start";
if (cmd === "start") start();
else if (cmd === "stop") stop();
else if (cmd === "restart") {
  stop();
  start();
} else {
  console.error("Usage: node scripts/postgres.mjs [start|stop|restart]");
  process.exit(1);
}
