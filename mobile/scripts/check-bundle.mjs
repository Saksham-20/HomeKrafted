/**
 * The fourth CI step's teeth (DX-3 / DX-4).
 *
 * `expo export` proves the bundle builds. This proves *what is in it* —
 * because the two things this package promises to leave out are both
 * invisible to `tsc`, `eslint` and `jest`, and both regress silently:
 *
 *   * `client/lib/data/**` — 204 KB of mock fixtures that 22 shared
 *     `lib/api` modules import statically. Metro does not tree-shake, so
 *     a literal `isMockMode() === false` kills the branch and not the
 *     import. `metro.config.js` stubs the directory; this checks it.
 *
 *   * `client/lib/api/admin.ts` — 92 KB, reachable only through the
 *     `lib/api` barrel (`index.ts:26` is `export * from "./admin"`). The
 *     rule is that the app imports `@shared/api/<module>` and never the
 *     barrel, and one careless import would quietly ship the admin
 *     client to every shopper's phone.
 *
 * And one positive assertion, because the alias failing *open* is the
 * worst outcome (E1): the platform `http` shim must be in the graph and
 * the web one must not.
 *
 * Reads the source maps rather than the bytecode — `.hbc` is compiled
 * Hermes and cannot be grepped for module paths.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const dist = path.resolve(import.meta.dirname, "../dist");

const BANNED = [
  { pattern: /client\/lib\/data\//, why: "mock fixtures (204 KB) — metro.config.js should stub client/lib/data" },
  { pattern: /client\/lib\/api\/admin\.ts/, why: "the admin client (92 KB) — import @shared/api/<module>, never the barrel" },
  { pattern: /client\/lib\/api\/http\.ts/, why: "the WEB http client — the metro resolveRequest alias is not firing (E1)" },
  { pattern: /client\/lib\/auth\/session\.ts/, why: "the WEB session layer, which reads window.localStorage (E1)" },
  { pattern: /client\/lib\/api\/unreachable\.ts/, why: "the WEB reachability probe, which fetches a same-origin favicon (E1)" },
  {
    pattern: /client\/lib\/gift\/gift-intent\.ts/,
    why: "reads window.sessionStorage and eats its own TypeError — silent data loss on Hermes; metro.config.js REFUSED should have thrown first",
  },
];

const REQUIRED = [/src\/platform\/http\.ts/];

/**
 * Ceilings on things a barrel import silently multiplies.
 *
 * `lucide-react-native` re-exports **3,616** icons and Metro does not
 * tree-shake, so one `import { Home } from "lucide-react-native"` put
 * 1,802 extra modules in the bundle — measured, 3,293 down to 1,491 when
 * the five tab icons moved to their `icons/<name>` subpaths. A count is
 * the right guard here rather than a name ban, because it also catches
 * a transitive dependency doing it.
 */
const CEILINGS = [
  {
    pattern: /lucide-react-native\/dist\/esm\/icons\//,
    max: 40,
    why: "a barrel import of lucide-react-native — use src/components/icons.ts",
  },
];

function mapFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...mapFiles(full));
    else if (entry.name.endsWith(".map")) out.push(full);
  }
  return out;
}

const maps = mapFiles(dist);
if (maps.length === 0) {
  console.error("check-bundle: no source maps in dist/ — run `expo export --source-maps` first.");
  process.exit(1);
}

let failed = false;

for (const file of maps) {
  const sources = JSON.parse(readFileSync(file, "utf8")).sources ?? [];
  const label = path.relative(dist, file);

  for (const { pattern, why } of BANNED) {
    const hits = sources.filter((s) => pattern.test(s));
    if (hits.length > 0) {
      failed = true;
      console.error(`check-bundle: ${label} contains ${hits.length} module(s) matching ${pattern}`);
      console.error(`  ${why}`);
      for (const hit of hits.slice(0, 5)) console.error(`  - ${hit}`);
    }
  }

  for (const { pattern, max, why } of CEILINGS) {
    const count = sources.filter((s) => pattern.test(s)).length;
    if (count > max) {
      failed = true;
      console.error(`check-bundle: ${label} has ${count} modules matching ${pattern} (max ${max})`);
      console.error(`  ${why}`);
    }
  }

  for (const pattern of REQUIRED) {
    if (!sources.some((s) => pattern.test(s))) {
      failed = true;
      console.error(`check-bundle: ${label} is MISSING a module matching ${pattern}`);
    }
  }

  if (!failed) console.log(`check-bundle: ${label} ok (${sources.length} modules)`);
}

process.exit(failed ? 1 : 0);
