/**
 * Boots the REAL API for a contract run: the built `dist/main.js` (the same
 * bootstrap production runs) against a scratch Postgres database, with a
 * private working directory and a minimal environment.
 *
 * Used by `client/scripts/contract-admin.mjs` (the admin panel's `lib/api`
 * against the real server). `rider/scripts/contract-run.mjs` carries its own
 * copy of the same logic, written first; this file is that logic factored out
 * so the next contract harness does not need a third copy. Nothing here knows
 * what is being tested — it starts a server and hands back where it is.
 *
 * What it guarantees, and why each matters:
 *
 * - **A scratch database, migrated from zero.** `prisma migrate deploy`
 *   applies every migration in order, so a harness also finds a migration that
 *   does not apply. The database is created if missing and left in place
 *   afterwards (so a rerun is quick), unless `freshDb` asked for a uniquely
 *   named one — which is dropped again, and only because this run created it.
 *   **It never drops a database it did not create.**
 * - **A minimal environment, on purpose.** The child is NOT given
 *   `...process.env`: nothing from the developer's shell (a real `TWILIO_*`,
 *   `RESEND_API_KEY`, `RAZORPAY_*`…) may reach the server under test, and it
 *   runs with `cwd` set to a temp directory so `dotenv` finds no `.env`. With
 *   no provider keys every outbound channel is the logged stub.
 * - **A build only when needed.** `dist/` is rebuilt only if it is missing or
 *   older than `src/` or the Prisma schema (or never, with `skipBuild`).
 * - **Its own files.** `RIDER_KYC_DIR` and `UPLOAD_DIR` are under the temp
 *   directory and are removed by `stop()`.
 */
import { spawn, spawnSync } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_SERVER_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Newest mtime under a directory, recursively. */
function newestMtime(dir) {
  let latest = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    latest = Math.max(latest, entry.isDirectory() ? newestMtime(full) : statSync(full).mtimeMs);
  }
  return latest;
}

/**
 * @param {object} options
 * @param {string} options.label            short name for log lines and temp dirs, e.g. "admin"
 * @param {string} [options.defaultDbName]  database used when neither `dbName` nor CONTRACT_DB_NAME is given
 * @param {string} [options.dbName]         explicit database name
 * @param {boolean} [options.freshDb]       create a uniquely named database and drop it in `stop()`
 * @param {boolean} [options.skipBuild]     never rebuild `dist/`
 * @param {Record<string,string>} [options.env]  extra server environment, applied last
 * @param {string} [options.serverDir]      the server package (defaults to this file's own)
 * @param {(message: string) => void} [options.log]
 */
export async function startContractServer(options) {
  const { label, freshDb = false, skipBuild = false, env: extraEnv = {}, serverDir = DEFAULT_SERVER_DIR } = options;
  const log = options.log ?? ((message) => console.log(`[contract:${label}] ${message}`));
  const fail = (message) => {
    throw new Error(message);
  };

  const pgBase = (process.env.CONTRACT_PG_BASE ?? `postgresql://${os.userInfo().username}@localhost:5432`).replace(/\/$/, "");
  const pgUrl = new URL(pgBase);
  const pgArgs = ["-h", pgUrl.hostname || "localhost", "-p", pgUrl.port || "5432", ...(pgUrl.username ? ["-U", decodeURIComponent(pgUrl.username)] : [])];
  const pgEnv = { ...process.env, ...(pgUrl.password ? { PGPASSWORD: decodeURIComponent(pgUrl.password) } : {}) };
  const sh = (command, args, opts = {}) => spawnSync(command, args, { encoding: "utf8", env: pgEnv, ...opts });

  const dbName = freshDb
    ? `hk_contract_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    : (options.dbName ?? process.env.CONTRACT_DB_NAME ?? options.defaultDbName ?? `hk_contract_${label}`);
  if (!/^[a-z_][a-z0-9_]*$/i.test(dbName)) fail(`database name "${dbName}" is not a plain identifier`);
  const databaseUrl = `${pgBase}/${dbName}?schema=public`;

  const dbExists = (name) => {
    const r = sh("psql", [...pgArgs, "-d", "postgres", "-tAc", `SELECT 1 FROM pg_database WHERE datname = '${name}'`]);
    if (r.status !== 0) fail(`could not ask Postgres whether ${name} exists — is it running, and is CONTRACT_PG_BASE right?\n${r.stderr}`);
    return r.stdout.trim() === "1";
  };

  let createdDb = false;
  if (!dbExists(dbName)) {
    const r = sh("createdb", [...pgArgs, dbName]);
    if (r.status !== 0) fail(`could not create database ${dbName}:\n${r.stderr}`);
    createdDb = true;
    log(`created database ${dbName}`);
  } else if (freshDb) {
    fail(`--fresh-db picked a name that already exists (${dbName}); run again`);
  } else {
    log(`using existing database ${dbName} (left in place afterwards)`);
  }

  let tmp = null;
  let server = null;
  let stopped = false;

  async function stop() {
    if (stopped) return;
    stopped = true;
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
    if (freshDb && createdDb) {
      const r = sh("dropdb", [...pgArgs, "--if-exists", dbName]);
      if (r.status === 0) log(`dropped database ${dbName}`);
      else console.error(`[contract:${label}] could not drop ${dbName}: ${r.stderr}`);
    }
  }

  try {
    // 1. Migrations: every one, in order, on this database.
    const migrate = sh("npx", ["prisma", "migrate", "deploy"], { cwd: serverDir, env: { ...pgEnv, DATABASE_URL: databaseUrl } });
    const migrateOut = `${migrate.stdout}${migrate.stderr}`;
    if (migrate.status !== 0) fail(`prisma migrate deploy failed:\n${migrateOut}`);
    const migrationCount = readdirSync(path.join(serverDir, "prisma", "migrations")).filter((n) => /^\d{14}_/.test(n)).length;
    log(`migrations: ${/No pending migrations/.test(migrateOut) ? `already applied (${migrationCount} in the tree)` : `applied — ${migrationCount} in the tree`}`);

    // 2. The server build, unless it is already newer than every source file.
    const dist = path.join(serverDir, "dist", "main.js");
    const stale =
      !existsSync(dist) ||
      statSync(dist).mtimeMs < Math.max(newestMtime(path.join(serverDir, "src")), statSync(path.join(serverDir, "prisma", "schema.prisma")).mtimeMs);
    if (stale && !skipBuild) {
      log("building server (server/dist is missing or older than server/src)…");
      const build = sh("npm", ["run", "build"], { cwd: serverDir });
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
    tmp = mkdtempSync(path.join(os.tmpdir(), `hk-${label}-contract-`));
    const kycDir = path.join(tmp, "kyc");
    const uploadDir = path.join(tmp, "uploads");
    mkdirSync(kycDir);
    mkdirSync(uploadDir);
    const serverLogFile = path.join(tmp, "server.log");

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
      RIDER_KYC_DIR: kycDir,
      STORAGE_DRIVER: "local",
      UPLOAD_DIR: uploadDir,
      // Sign-up, sign-in and admin-setup traffic, and a story making a few
      // hundred admin calls a minute from one address, must not trip the
      // per-IP limiters. (The per-rider SOS / export / deletion budgets are
      // left at their real defaults; a harness that needs them says so.)
      THROTTLE_LIMIT: "100000",
      THROTTLE_AUTH_LIMIT: "100000",
      THROTTLE_REVIEWS_LIMIT: "100000",
      ...extraEnv,
    };

    const logStream = createWriteStream(serverLogFile);
    server = spawn(process.execPath, [dist], { cwd: tmp, env: serverEnv, stdio: ["ignore", "pipe", "pipe"] });
    server.stdout.pipe(logStream);
    server.stderr.pipe(logStream);
    let exitedWith = null;
    server.on("exit", (code) => {
      exitedWith = code ?? -1;
    });

    const tail = () => readFileSync(serverLogFile, "utf8").split("\n").slice(-40).join("\n");
    const origin = `http://127.0.0.1:${port}`;
    const deadline = Date.now() + 90_000;
    for (;;) {
      if (exitedWith !== null) fail(`the server exited with code ${exitedWith} before answering.\n${tail()}`);
      try {
        const res = await fetch(`${origin}/health/db`);
        if (res.ok) break;
      } catch {
        // not listening yet
      }
      if (Date.now() > deadline) fail(`the server did not answer /health/db within 90s.\n${tail()}`);
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    log(`server up at ${origin} (no provider keys, SITE_URL https, kyc and uploads under a temp directory)`);

    return {
      apiUrl: `${origin}/api/v1`,
      origin,
      databaseUrl,
      dbName,
      kycDir,
      uploadDir,
      serverLogFile,
      /**
       * Server log lines that mention an error, a warning or a 5xx — for a failed run.
       * The `… STUB — not sent` warnings are left out: with no provider keys
       * (which is the point of this environment) every message the run causes
       * is logged as one, so they are the expected sound of a healthy run and
       * would bury the line that matters.
       */
      problemLines(limit = 30) {
        const lines = readFileSync(serverLogFile, "utf8")
          .split("\n")
          .filter((line) => /error|warn|exception|\b5\d\d\b/i.test(line) && !/\bSTUB\b/.test(line));
        return lines.slice(-limit);
      },
      stop,
    };
  } catch (error) {
    await stop();
    throw error;
  }
}
