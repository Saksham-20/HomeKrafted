// Metro config — the mechanism the whole shared-code contract rests on.
//
// Two halves, and BOTH are required (docs/APP.md §4, §5):
//
//   1. `watchFolders` lets Metro read files outside this package at all.
//      Without it `../client/lib/**` is simply not in the graph.
//
//   2. `resolveRequest` REDIRECTS three of those files to our own shims.
//      This is the half that is easy to leave out, and leaving it out
//      fails in the worst possible way: `tsconfig`'s `@/lib/*` path makes
//      `import { http } from "./http"` inside a shared api module RESOLVE,
//      so Metro happily bundles `client/lib/api/http.ts` — which reaches
//      `window.localStorage` (auth/session.ts) and fetches a same-origin
//      `/favicon.ico` (api/unreachable.ts). 30 of the ~36 `lib/api`
//      modules import `./http`, so that is the whole data layer, and the
//      failure arrives at runtime as `window is not defined` inside a
//      file nobody in this package wrote.
//
// `blockList` is the third leg: node resolution walks UP from the
// requiring file, so a shared file requiring `react` would find
// `client/node_modules/react` (Next's pin) while the app has Expo's —
// two Reacts, and "Invalid hook call" with a stack naming neither
// package. Blocking `client/node_modules` makes that a build-time
// resolution error instead. `client/lib/shared-boundary.spec.ts` is the
// other guard.
//
// It is deliberately a blockList rather than
// `resolver.disableHierarchicalLookup`, which was the first attempt and
// is too blunt: it also stops Metro finding a package's OWN nested
// dependencies, and npm nests whenever versions conflict. Measured —
// `expo-router` keeps its `@expo/metro-runtime` under
// `node_modules/expo-router/node_modules/`, and the export failed on it
// immediately. Block the one directory that is actually hazardous.
const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const projectRoot = __dirname;
const clientRoot = path.resolve(projectRoot, "../client");
const workspaceRoot = path.resolve(projectRoot, "..");

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const config = getDefaultConfig(projectRoot);

config.watchFolders = [clientRoot];

// The three web-coupled modules, by absolute path, mapped to their shim.
// Keyed on the resolved file so a rename in `client/` fails loudly here
// rather than silently reverting to the web implementation.
const ALIASES = {
  [path.join(clientRoot, "lib/api/http")]: path.join(projectRoot, "src/platform/http.ts"),
  [path.join(clientRoot, "lib/auth/session")]: path.join(projectRoot, "src/platform/session.ts"),
  [path.join(clientRoot, "lib/api/unreachable")]: path.join(
    projectRoot,
    "src/platform/reachability.ts",
  ),
};

// `client/lib/data/**` is stubbed rather than aliased one file at a time
// — 22 shared `lib/api` modules import a fixture array statically and
// Metro does not tree-shake, so the 204 KB rides along whatever
// `isMockMode()` returns. See src/platform/mock-data-stub.ts.
const MOCK_DATA_ROOT = path.join(clientRoot, "lib/data");
const MOCK_DATA_STUB = path.join(projectRoot, "src/platform/mock-data-stub.ts");

// Shared modules that RESOLVE and are wrong, with no runtime symptom.
//
// A stub is the right answer when something must still be importable
// (`lib/data` is, because 22 modules import it statically). Here nothing
// should import these at all, so the honest failure is at build time —
// a Metro resolution error naming the file that asked, rather than a
// screen that quietly does nothing on a device.
//
// `gift/gift-intent` reads `window.sessionStorage`. Hermes defines
// `window` and not `sessionStorage`, so the TypeError lands in that
// module's own catch: every read answers EMPTY_GIFT_INTENT and every
// write is discarded, in silence. The web keeps it; the app gets the
// real split in A4 (the pure half — the type, EMPTY_GIFT_INTENT,
// hasGiftIntent, the validating parse — away from the storage half).
const REFUSED = {
  [path.join(clientRoot, "lib/gift/gift-intent")]:
    "reads window.sessionStorage and swallows its own TypeError — on Hermes it " +
    "silently loses every gift the buyer asked for. A4 splits the pure half out; " +
    "until then the app has no gift-intent hand-off.",
};

/** The absolute path a request from `origin` points at, or null if it points outside client/lib. */
function resolveSharedTarget(origin, moduleName) {
  if (moduleName.startsWith("@/lib/")) {
    return path.join(clientRoot, "lib", moduleName.slice("@/lib/".length));
  }
  if (moduleName.startsWith("@shared/")) {
    return path.join(clientRoot, "lib", moduleName.slice("@shared/".length));
  }
  if (moduleName.startsWith(".") && origin && origin.startsWith(clientRoot)) {
    return path.resolve(path.dirname(origin), moduleName);
  }
  return null;
}

const defaultResolveRequest = config.resolver.resolveRequest;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const target = resolveSharedTarget(context.originModulePath, moduleName);
  if (target) {
    const shim = ALIASES[target];
    if (shim) return { type: "sourceFile", filePath: shim };
    const refusal = REFUSED[target];
    if (refusal) {
      throw new Error(
        `Refusing to bundle ${path.relative(clientRoot, target)} — ${refusal}\n` +
          `  imported by ${context.originModulePath}`,
      );
    }
    if (target === MOCK_DATA_ROOT || target.startsWith(`${MOCK_DATA_ROOT}${path.sep}`)) {
      return { type: "sourceFile", filePath: MOCK_DATA_STUB };
    }
  }
  return (defaultResolveRequest ?? context.resolveRequest)(context, moduleName, platform);
};

config.resolver.nodeModulesPaths = [path.join(projectRoot, "node_modules")];
config.resolver.blockList = [new RegExp(`^${escapeRegExp(path.join(clientRoot, "node_modules"))}/.*$`)];
config.resolver.unstable_enableSymlinks = true;

// Metro does not know about tsconfig `paths`; Expo's config reads them, but
// only for this package's own root. Point the two shared prefixes here so
// the mapping is stated once and cannot drift from tsconfig.json.
config.resolver.extraNodeModules = {
  ...config.resolver.extraNodeModules,
  "@shared": path.join(clientRoot, "lib"),
};

module.exports = config;

// Referenced so a reader does not wonder why it is computed.
void workspaceRoot;
