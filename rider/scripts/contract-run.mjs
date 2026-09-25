#!/usr/bin/env node
/**
 * `npm run contract` — proves the rider app talks to the real server.
 *
 * It boots the REAL API (the built `server/dist/main.js`, the same bootstrap
 * production runs) against a scratch Postgres database, then drives the
 * rider app's REAL `src/api/**` modules at it from a Node jest project
 * (`jest.contract.config.js`, tests in `test/contract/`).
 *
 * Modes
 *   npm run contract                      boots everything itself (default)
 *   npm run contract -- --fresh-db        as above, on a brand-new database
 *                                         that is dropped again afterwards
 *   npm run contract -- --skip-build      trust the existing server/dist
 *   npm run contract -- -t "refresh"      anything after `--` goes to jest
 *   CONTRACT_API_URL=... npm run contract point it at a server you already
 *                                         run (see --help for the variables)
 *
 * What it never does: touch a database it did not create the connection
 * string for, load server/.env (the server runs with its own cwd, so a
 * developer's real provider keys cannot leak in), or drop a database it did
 * not create. The scratch database itself is left in place between runs;
 * the run removes every row it made and fails if any is left.
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, existsSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const RIDER_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SERVER_DIR = path.resolve(RIDER_DIR, "..", "server");
const require = createRequire(import.meta.url);

const HELP = `
npm run contract  —  the rider app against the real server

Default (managed): boots a scratch database and the built API, runs the story,
cleans up.
  --fresh-db      create a new uniquely named database, drop it afterwards
  --skip-build    do not rebuild server/dist even if server/src is newer
  --keep-server-log   print the server log even when the run passes
  --help
  --              everything after is passed to jest (e.g. -- -t "deletion")

Environment (managed mode)
  CONTRACT_PG_BASE   Postgres URL WITHOUT a database name.
                     Default: postgresql://<your user>@localhost:5432
  CONTRACT_DB_NAME   Database to use. Default: hk_r4_contract (created if
                     missing, migrated with \`prisma migrate deploy\`, left in place)

Point it at a server you are already running (external mode) — set:
  CONTRACT_API_URL        http://host:port/api/v1   (the API base URL)
  CONTRACT_DATABASE_URL   connection string of the database THAT server uses;
                          the run seeds a kitchen + orders into it and removes
                          them again. Use a scratch database, never a real one.
  CONTRACT_RIDER_PHONE    ten digits, never signed up before, and in that
                          server's OTP_TEST_PHONES (with OTP_TEST_CODE set)
  CONTRACT_OTP_CODE       the server's OTP_TEST_CODE (default 123456)
  CONTRACT_SELLER_PHONE   optional: a second whitelisted number, used to check
                          that a seller's number is refused enrolment
  CONTRACT_EXPECT_THROTTLES=false   if that server's THROTTLE_SOS_LIMIT / THROTTLE_RIDER_EXPORT_LIMIT /
                          THROTTLE_RIDER_DELETION_LIMIT are raised (the run then skips the three 429 checks)
The external server must have RIDER_DISPATCH_ENABLED=true (offers are made by its
5-second dispatch loop), no THROTTLE_* limits low enough to trip the run, and
SITE_URL set to an https origin. Files it writes to its own RIDER_KYC_DIR /
UPLOAD_DIR are named by the rider's id and are not removed by this run.
`;

function log(message) {
  console.log(`[contract] ${message}`);
}

function fail(message) {
  console.error(`[contract] ${message}`);
  process.exit(1);
}

const argv = process.argv.slice(2);
const dashDash = argv.indexOf("--");
const own = dashDash === -1 ? argv : argv.slice(0, dashDash);
const jestArgs = dashDash === -1 ? [] : argv.slice(dashDash + 1);
if (own.includes("--help") || own.includes("-h")) {
  console.log(HELP);
  process.exit(0);
}
const flags = {
  freshDb: own.includes("--fresh-db"),
  skipBuild: own.includes("--skip-build"),
  keepServerLog: own.includes("--keep-server-log"),
};

function runJest(env) {
  // `jest`'s package `exports` hides `bin/jest.js` from require.resolve, so go through its package.json.
  const jestBin = path.join(path.dirname(require.resolve("jest/package.json", { paths: [RIDER_DIR] })), "bin", "jest.js");
  const child = spawn(process.execPath, [jestBin, "--config", path.join(RIDER_DIR, "jest.contract.config.js"), "--runInBand", ...jestArgs], {
    cwd: RIDER_DIR,
    stdio: "inherit",
    env: { ...process.env, ...env },
  });
  return new Promise((resolve) => child.on("exit", (code, signal) => resolve(code ?? (signal ? 1 : 0))));
}

// ---------------------------------------------------------------------
// External mode
// ---------------------------------------------------------------------
if (process.env.CONTRACT_API_URL) {
  for (const name of ["CONTRACT_DATABASE_URL", "CONTRACT_RIDER_PHONE"]) {
    if (!process.env[name]) fail(`${name} must be set together with CONTRACT_API_URL. Run with --help.`);
  }
  log(`external mode: ${process.env.CONTRACT_API_URL}`);
  process.exit(await runJest({}));
}

// ---------------------------------------------------------------------
// Managed mode
// ---------------------------------------------------------------------
const pgBase = (process.env.CONTRACT_PG_BASE ?? `postgresql://${os.userInfo().username}@localhost:5432`).replace(/\/$/, "");
const pgUrl = new URL(pgBase);
const pgArgs = ["-h", pgUrl.hostname || "localhost", "-p", pgUrl.port || "5432", ...(pgUrl.username ? ["-U", decodeURIComponent(pgUrl.username)] : [])];
const pgEnv = { ...process.env, ...(pgUrl.password ? { PGPASSWORD: decodeURIComponent(pgUrl.password) } : {}) };

const dbName = flags.freshDb
  ? `hk_contract_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  : (process.env.CONTRACT_DB_NAME ?? "hk_r4_contract");
if (!/^[a-z_][a-z0-9_]*$/i.test(dbName)) fail(`database name "${dbName}" is not a plain identifier`);
const databaseUrl = `${pgBase}/${dbName}?schema=public`;

function sh(command, args, options = {}) {
  return spawnSync(command, args, { encoding: "utf8", env: pgEnv, ...options });
}

/** Whether a database exists. */
function dbExists(name) {
  const r = sh("psql", [...pgArgs, "-d", "postgres", "-tAc", `SELECT 1 FROM pg_database WHERE datname = '${name}'`]);
  if (r.status !== 0) fail(`could not ask Postgres whether ${name} exists — is it running, and is CONTRACT_PG_BASE right?\n${r.stderr}`);
  return r.stdout.trim() === "1";
}

let createdDb = false;
if (!dbExists(dbName)) {
  const r = sh("createdb", [...pgArgs, dbName]);
  if (r.status !== 0) fail(`could not create database ${dbName}:\n${r.stderr}`);
  createdDb = true;
  log(`created database ${dbName}`);
} else if (flags.freshDb) {
  fail(`--fresh-db picked a name that already exists (${dbName}); run again`);
} else {
  log(`using existing database ${dbName} (left in place afterwards)`);
}

let tmp = null;
let server = null;
let serverLogFile = null;

async function cleanupEverything() {
  if (server && server.exitCode === null) {
    server.kill("SIGTERM");
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        server.kill("SIGKILL");
        resolve();
      }, 5000);
      server.on("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
  if (tmp) rmSync(tmp, { recursive: true, force: true });
  // Only a database this run created is this run's to drop.
  if (flags.freshDb && createdDb) {
    const r = sh("dropdb", [...pgArgs, "--if-exists", dbName]);
    if (r.status === 0) log(`dropped database ${dbName}`);
    else console.error(`[contract] could not drop ${dbName}: ${r.stderr}`);
  }
}

process.on("SIGINT", async () => {
  await cleanupEverything();
  process.exit(130);
});

try {
  // 1. Migrations: every one, in order, on this database.
  const migrate = sh("npx", ["prisma", "migrate", "deploy"], { cwd: SERVER_DIR, env: { ...pgEnv, DATABASE_URL: databaseUrl } });
  const migrateOut = `${migrate.stdout}${migrate.stderr}`;
  if (migrate.status !== 0) fail(`prisma migrate deploy failed:\n${migrateOut}`);
  const migrationCount = readdirSync(path.join(SERVER_DIR, "prisma", "migrations")).filter((n) => /^\d{14}_/.test(n)).length;
  log(`migrations: ${/No pending migrations/.test(migrateOut) ? `already applied (${migrationCount} in the tree)` : `applied — ${migrationCount} in the tree`}`);

  // 2. The server build, unless it is already newer than every source file.
  const newest = (dir) => {
    let latest = 0;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      latest = Math.max(latest, entry.isDirectory() ? newest(full) : statSync(full).mtimeMs);
    }
    return latest;
  };
  const dist = path.join(SERVER_DIR, "dist", "main.js");
  const stale =
    !existsSync(dist) ||
    statSync(dist).mtimeMs < Math.max(newest(path.join(SERVER_DIR, "src")), statSync(path.join(SERVER_DIR, "prisma", "schema.prisma")).mtimeMs);
  if (stale && !flags.skipBuild) {
    log("building server (server/dist is missing or older than server/src)…");
    const build = sh("npm", ["run", "build"], { cwd: SERVER_DIR });
    if (build.status !== 0) fail(`server build failed:\n${build.stdout}${build.stderr}`);
  } else if (stale) {
    if (!existsSync(dist)) fail("--skip-build was given but server/dist/main.js does not exist");
    log("server/dist looks older than server/src, but --skip-build was given");
  } else {
    log("server/dist is up to date");
  }

  // 3. A free port, a private working directory, a minimal environment.
  const port = await new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port: p } = probe.address();
      probe.close(() => resolve(p));
    });
  });
  tmp = mkdtempSync(path.join(os.tmpdir(), "hk-rider-contract-"));
  const kycDir = path.join(tmp, "kyc");
  const uploadDir = path.join(tmp, "uploads");
  mkdirSync(kycDir);
  mkdirSync(uploadDir);
  serverLogFile = path.join(tmp, "server.log");

  const digits = () => String(Math.floor(Math.random() * 100000)).padStart(5, "0");
  const riderPhone = `98450${digits()}`;
  const sellerPhone = `98451${digits()}`;

  // Deliberately NOT `...process.env`: nothing from this shell (a real
  // TWILIO_*, RESEND_API_KEY, RAZORPAY_* …) may reach the server under test,
  // and the server runs with cwd = tmp so dotenv finds no `.env`.
  const serverEnv = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    LANG: process.env.LANG ?? "en_US.UTF-8",
    TMPDIR: process.env.TMPDIR ?? os.tmpdir(),
    NODE_ENV: "development",
    PORT: String(port),
    DATABASE_URL: databaseUrl,
    JWT_ACCESS_SECRET: "contract-access-secret",
    JWT_REFRESH_SECRET: "contract-refresh-secret",
    CLIENT_ORIGIN: "http://localhost:3000",
    SITE_URL: "https://homekrafted.in",
    // The scoped OTP bypass, for the test numbers only (CLAUDE.md, M18): the
    // shape production runs, never a code that works for any number.
    OTP_TEST_CODE: "123456",
    OTP_TEST_PHONES: `+91${riderPhone},+91${sellerPhone}`,
    // Offers are made by the 5-second dispatch loop; this is what turns it on.
    RIDER_DISPATCH_ENABLED: "true",
    RIDER_KYC_DIR: kycDir,
    STORAGE_DRIVER: "local",
    UPLOAD_DIR: uploadDir,
    // The signup, sign-in and admin-setup traffic must not trip the auth
    // limiter; the SOS (5/min) and export (3/h) limits are left at their
    // real defaults on purpose — the run asserts they answer 429.
    THROTTLE_LIMIT: "100000",
    THROTTLE_AUTH_LIMIT: "100000",
    THROTTLE_REVIEWS_LIMIT: "100000",
  };

  const logStream = (await import("node:fs")).createWriteStream(serverLogFile);
  server = spawn(process.execPath, [path.join(SERVER_DIR, "dist", "main.js")], { cwd: tmp, env: serverEnv, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.pipe(logStream);
  server.stderr.pipe(logStream);
  let serverExited = null;
  server.on("exit", (code) => {
    serverExited = code;
  });

  const origin = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 90_000;
  for (;;) {
    if (serverExited !== null) fail(`the server exited with code ${serverExited} before answering.\n${readFileSync(serverLogFile, "utf8").split("\n").slice(-40).join("\n")}`);
    try {
      const res = await fetch(`${origin}/health/db`);
      if (res.ok) break;
    } catch {
      // not listening yet
    }
    if (Date.now() > deadline) fail(`the server did not answer /health/db within 90s.\n${readFileSync(serverLogFile, "utf8").split("\n").slice(-40).join("\n")}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  log(`server up at ${origin} (dispatch on, scoped OTP for two test numbers, SITE_URL https, no provider keys)`);

  const code = await runJest({
    CONTRACT_API_URL: `${origin}/api/v1`,
    CONTRACT_DATABASE_URL: databaseUrl,
    CONTRACT_RIDER_PHONE: riderPhone,
    CONTRACT_SELLER_PHONE: sellerPhone,
    CONTRACT_OTP_CODE: "123456",
    CONTRACT_EXPECT_THROTTLES: "true",
  });

  if (code !== 0 || flags.keepServerLog) {
    const lines = readFileSync(serverLogFile, "utf8").split("\n").filter((l) => /error|warn|exception|\b5\d\d\b/i.test(l));
    console.log(`[contract] server log lines mentioning an error or warning (${lines.length}):`);
    console.log(lines.slice(-30).join("\n"));
  }
  await cleanupEverything();
  process.exit(code);
} catch (error) {
  console.error(error);
  await cleanupEverything();
  process.exit(1);
}
