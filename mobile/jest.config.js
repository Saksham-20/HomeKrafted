// Resolution here MIRRORS `metro.config.js`. If the two disagree, jest
// tests the web session layer and the app ships something else — which is
// the exact failure the alias exists to prevent, tested green.
//
// Two halves, for two kinds of import:
//   * `moduleNameMapper` covers the alias prefixes an app file writes.
//   * `resolver` covers the RELATIVE imports the shared files write among
//     themselves (`client/lib/auth/must-change-password.ts` requires
//     `./session`). A pattern over request strings cannot tell those
//     apart; only the origin module can. See test/resolver.js.
const path = require("node:path");

const clientLib = path.resolve(__dirname, "../client/lib");

module.exports = {
  preset: "jest-expo",
  setupFiles: ["<rootDir>/test/setup.js"],
  resolver: "<rootDir>/test/resolver.js",
  moduleNameMapper: {
    // Aliases first — these must win over the generic prefixes below.
    "^@shared/api/http$": "<rootDir>/src/platform/http.ts",
    "^@shared/auth/session$": "<rootDir>/src/platform/session.ts",
    "^@shared/api/unreachable$": "<rootDir>/src/platform/reachability.ts",
    "^@/lib/api/http$": "<rootDir>/src/platform/http.ts",
    "^@/lib/auth/session$": "<rootDir>/src/platform/session.ts",
    "^@/lib/api/unreachable$": "<rootDir>/src/platform/reachability.ts",
    // Refused, not aliased — the module resolves and compiles and is
    // wrong only on a device. Routed to a stub that throws at IMPORT so
    // the reason survives: a bare resolver throw is rewritten by jest
    // into "Could not locate module", which reads as a typo.
    "^@shared/gift/gift-intent$": "<rootDir>/src/platform/gift-intent-refused.ts",
    "^@/lib/gift/gift-intent$": "<rootDir>/src/platform/gift-intent-refused.ts",
    // client/lib/data does not ship (DX-4) — 22 shared modules import a
    // fixture statically and Metro does not tree-shake. Mirrors metro.
    "^@shared/data(/.*)?$": "<rootDir>/src/platform/mock-data-stub.ts",
    "^@/lib/data(/.*)?$": "<rootDir>/src/platform/mock-data-stub.ts",
    "^@shared/(.*)$": `${clientLib}/$1`,
    "^@/lib/(.*)$": `${clientLib}/$1`,
    "^@/(.*)$": "<rootDir>/src/$1",
  },
  // jest-expo's transform key is `\.[jt]sx?$`, which does not match
  // `.mjs`. Metro DOES transform those files — `lucide-react-native`
  // resolves its `./icons/*` subpath to `dist/esm/icons/<name>.mjs`
  // under the `react-native` export condition — so without this, jest
  // and Metro disagree about a file the app actually ships, and the
  // disagreement surfaces as "Cannot use import statement outside a
  // module" the first time a spec renders a screen with an icon on it.
  transform: {
    "\\.mjs$": ["babel-jest", { configFile: require.resolve("./babel.config.js") }],
  },
  transformIgnorePatterns: [
    // `lucide-react-native/icons/<name>` is an untranspiled `.mjs` — the
    // per-icon subpaths that keep 1,800 barrel modules out of the bundle
    // are ESM, so anything RENDERING an icon needs them transformed.
    // Nothing did until a screen imported one.
    "node_modules/(?!((jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@sentry/.*|native-base|react-native-svg|lucide-react-native))",
  ],
};
