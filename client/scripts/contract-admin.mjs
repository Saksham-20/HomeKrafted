#!/usr/bin/env node
/**
 * `npm run contract:admin` — proves the admin panel's rider-fleet `lib/api`
 * layer talks to the real server.
 *
 * It boots the REAL API (the built `server/dist/main.js`, the same bootstrap
 * production runs) against a scratch Postgres database, then drives the
 * client's REAL `lib/api/admin-{riders,sos,zones,deliveries,rider-money}.ts`
 * — through the real `lib/api/http.ts` and the real `lib/auth/session.ts` —
 * from a Node jest project (`jest.contract.config.js`, tests in
 * `test-contract/`).
 *
 * Modes
 *   npm run contract:admin                    boots everything itself (default)
 *   npm run contract:admin -- --fresh-db      the same on a brand-new database
 *                                             that is dropped again afterwards
 *   npm run contract:admin -- --skip-build    trust the existing server/dist
 *   npm run contract:admin -- -t "payouts"    anything after `--` goes to jest
 *   CONTRACT_API_URL=... npm run contract:admin
 *                                             point it at a server you already
 *                                             run (see --help)
 *
 * What it never does: touch a database it did not create the connection
 * string for, load server/.env (the server runs with its own cwd, so a
 * developer's real provider keys cannot leak in), or drop a database it did
 * not create. The scratch database itself is left in place between runs; the
 * run removes every row it made and fails if any is left.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { startContractServer } from "../../server/scripts/contract-server.mjs";

const CLIENT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

const HELP = `
npm run contract:admin  —  the admin panel's rider-fleet API layer against the real server

Default (managed): boots a scratch database and the built API, runs the story,
cleans up.
  --fresh-db          create a new uniquely named database, drop it afterwards
  --skip-build        do not rebuild server/dist even if server/src is newer
  --keep-server-log   print the server log lines mentioning an error even when the run passes
  --help
  --                  everything after is passed to jest (e.g. -- -t "payouts")

Environment (managed mode)
  CONTRACT_PG_BASE    Postgres URL WITHOUT a database name.
                      Default: postgresql://<your user>@localhost:5432
  CONTRACT_DB_NAME    Database to use. Default: hk_r4_c2 (created if missing,
                      migrated with \`prisma migrate deploy\`, left in place)

Point it at a server you are already running (external mode) — set:
  CONTRACT_API_URL        http://host:port/api/v1   (the API base URL)
  CONTRACT_DATABASE_URL   connection string of the database THAT server uses.
                          The run seeds riders, a kitchen, orders, deposits and
                          deliveries into it and removes them again. Use a
                          scratch database, never a real one.
The external server needs THROTTLE_LIMIT / THROTTLE_AUTH_LIMIT raised (the run
makes a few hundred admin calls from one address) and no provider keys. It does
not need RIDER_DISPATCH_ENABLED (the run expects jobs to stay unassigned until
an admin acts) and does not need the scoped OTP bypass: the admin signs in with
an email and password. Files the run uploads to that server's RIDER_KYC_DIR are
named by the rider's id and are not removed by this run.
`;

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

const log = (message) => console.log(`[contract:admin] ${message}`);

function runJest(env) {
  // `jest`'s package `exports` hides `bin/jest.js` from require.resolve, so go through its package.json.
  const jestBin = path.join(path.dirname(require.resolve("jest/package.json", { paths: [CLIENT_DIR] })), "bin", "jest.js");
  const child = spawn(process.execPath, [jestBin, "--config", path.join(CLIENT_DIR, "jest.contract.config.js"), "--runInBand", ...jestArgs], {
    cwd: CLIENT_DIR,
    stdio: "inherit",
    env: { ...process.env, ...env },
  });
  return new Promise((resolve) => child.on("exit", (code, signal) => resolve(code ?? (signal ? 1 : 0))));
}

// ---------------------------------------------------------------------
// External mode
// ---------------------------------------------------------------------
if (process.env.CONTRACT_API_URL) {
  if (!process.env.CONTRACT_DATABASE_URL) {
    console.error("[contract:admin] CONTRACT_DATABASE_URL must be set together with CONTRACT_API_URL. Run with --help.");
    process.exit(1);
  }
  log(`external mode: ${process.env.CONTRACT_API_URL}`);
  process.exit(await runJest({}));
}

// ---------------------------------------------------------------------
// Managed mode
// ---------------------------------------------------------------------
let running = null;
process.on("SIGINT", async () => {
  await running?.stop();
  process.exit(130);
});

try {
  running = await startContractServer({
    label: "admin",
    defaultDbName: "hk_r4_c2",
    freshDb: flags.freshDb,
    skipBuild: flags.skipBuild,
    // Deliberately NOT turned on: with the dispatch loop off a job stays
    // `unassigned` until an admin acts, which is what the deliveries story
    // (reassign, cancel, override) needs to be deterministic.
    env: { RIDER_DISPATCH_ENABLED: "false" },
    log,
  });

  const code = await runJest({
    CONTRACT_API_URL: running.apiUrl,
    CONTRACT_DATABASE_URL: running.databaseUrl,
  });

  if (code !== 0 || flags.keepServerLog) {
    const lines = running.problemLines();
    console.log(`[contract:admin] server log lines mentioning an error or warning (${lines.length}):`);
    console.log(lines.join("\n"));
  }
  await running.stop();
  process.exit(code);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  await running?.stop();
  process.exit(1);
}
