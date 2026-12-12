/**
 * `client/lib/data/**` does not ship to the phone (DX-4).
 *
 * Every shared `lib/api` module statically imports its mock fixture array
 * — `import { products } from "@/lib/data/products"` — and **Metro does
 * not tree-shake**. So `isMockMode()` returning a literal `false` makes
 * the mock *branch* dead code, and does nothing at all about the 204 KB
 * of fixtures the import statement pulls in beside it. "The app drops it
 * by intent" is not a mechanism; this is.
 *
 * `metro.config.js` therefore resolves anything under `client/lib/data/`
 * to this file. That is only safe because of what the survey found: all
 * 22 importers are `lib/api/*` modules, and every one of them reads the
 * fixtures behind `isMockMode()`. The 23rd is `lib/auth/AuthContext.tsx`,
 * which imports React and is therefore a port rather than a shared file.
 *
 * The stub throws rather than returning `undefined`, because a fixture
 * silently reading as empty is how a catalogue page renders "nothing here
 * yet" over real data. If this ever fires, the mock branch has become
 * live and the bug is upstream of here.
 */

const message =
  "client/lib/data is not bundled into the native app (see src/platform/mock-data-stub.ts). " +
  "Something read a mock fixture, which means isMockMode() is no longer statically false.";

const stub = new Proxy(
  {},
  {
    get(_target, prop) {
      // Module-interop probes must not throw: babel reads `__esModule`
      // and `default` on the module object at import time, long before
      // anybody touches a fixture.
      if (prop === "__esModule") return true;
      if (prop === "default") return undefined;
      if (typeof prop === "symbol") return undefined;
      throw new Error(`${message} (read: ${String(prop)})`);
    },
  },
);

module.exports = stub;
