/**
 * jest's mirror of `metro.config.js`'s `resolveRequest`.
 *
 * It has to be a resolver rather than a `moduleNameMapper` entry, and
 * that is not a jest detail — it is the shape of the problem. A mapper
 * matches the **request string**, and the shared files reach the aliased
 * modules relatively: `client/lib/auth/must-change-password.ts:1` is
 * `import { getSession } from "./session"`. No pattern over request
 * strings can tell that `./session` from `client/lib/auth/` is the web
 * session layer while `./session` from `mobile/src/platform/` is ours.
 * Metro's `resolveRequest` gets the origin module; so does this.
 *
 * If the two ever disagree, jest tests the web session layer green and
 * the app ships something else — the exact failure the alias exists to
 * prevent. `test/shared-boundary.spec.ts` asserts they list the same
 * three modules.
 */
const path = require("node:path");

const clientRoot = path.resolve(__dirname, "../../client");
const mobileRoot = path.resolve(__dirname, "..");
const platform = path.resolve(__dirname, "../src/platform");

const ALIASES = {
  [path.join(clientRoot, "lib/api/http")]: path.join(platform, "http.ts"),
  [path.join(clientRoot, "lib/auth/session")]: path.join(platform, "session.ts"),
  [path.join(clientRoot, "lib/api/unreachable")]: path.join(platform, "reachability.ts"),
};

/**
 * Mirrors `metro.config.js`'s REFUSED map.
 *
 * Checked on the RESOLVED path rather than the request string, and on
 * absolute requests as well as relative ones, because
 * `moduleNameMapper`'s `^@shared/(.*)$` has already rewritten
 * `@shared/gift/gift-intent` into an absolute path by the time this
 * runs — a guard that only watched `./`-relative requests let every app
 * import straight through, which is the failure this file exists to
 * prevent, one layer up.
 *
 * Under jsdom the module **works** — `sessionStorage` is there — so
 * without this a spec would green-light the exact import that silently
 * loses a buyer's gift message on a device.
 */
const REFUSED = {
  [path.join(clientRoot, "lib/gift/gift-intent")]: path.join(
    platform,
    "gift-intent-refused.ts",
  ),
};

module.exports = (request, options) => {
  const basedir = options.basedir ?? "";
  const target = request.startsWith(".")
    ? basedir.startsWith(clientRoot)
      ? path.resolve(basedir, request)
      : null
    : path.isAbsolute(request) && request.startsWith(clientRoot)
      ? request.replace(/\.tsx?$/, "")
      : null;

  if (target) {
    const refusal = REFUSED[target];
    if (refusal) return refusal;
    const shim = ALIASES[target];
    if (shim) return shim;
  }
  // The second half of the mirror: metro sets `nodeModulesPaths` to this
  // package alone and `disableHierarchicalLookup: true`, so a bare
  // specifier in a shared file resolves in `mobile/node_modules` and
  // nowhere else. Node's own resolution would instead walk up from the
  // requiring file into `client/node_modules` — which is how a shared
  // file ends up holding Next's React while the app holds Expo's, and
  // the symptom is "Invalid hook call" with a stack naming neither
  // package. Same rule here, so the two cannot disagree.
  const bare = !request.startsWith(".") && !path.isAbsolute(request);
  if (bare && basedir.startsWith(clientRoot)) {
    return options.defaultResolver(request, {
      ...options,
      basedir: mobileRoot,
      paths: [path.join(mobileRoot, "node_modules")],
    });
  }

  return options.defaultResolver(request, options);
};

module.exports.ALIASES = ALIASES;
