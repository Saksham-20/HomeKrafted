// Runs before every contract test file, before any app module is imported.
//
// The one thing the app reads at import time is `process.env.EXPO_PUBLIC_API_URL`
// (`src/platform/env.ts`), which Metro inlines in a build; here it is simply
// set. Everything else the platform layer needs is a device API, stubbed as far
// as it must be and no further:
//
//  - `expo-secure-store` — an in-memory Map. The REAL session shim
//    (`src/platform/session.ts`) runs on top of it, including its write chain.
//  - `@react-native-community/netinfo` — "connected", so a failed request is
//    classified by asking the real server's `/health/db`, as it would be.
//  - `FormData` / `XMLHttpRequest` — see `support/rn-shims.ts`.

// With no API URL the app would fall back to its built-in default, which is
// PRODUCTION. A contract run must never be able to reach that by accident, so
// an unconfigured run points at a discard port instead (and `env.ts` in
// `test/contract/support` refuses to start the story without a real one).
process.env.EXPO_PUBLIC_API_URL = process.env.CONTRACT_API_URL || "http://127.0.0.1:9/api/v1";

jest.mock("expo-secure-store", () => {
  const store = new Map();
  return {
    getItemAsync: jest.fn(async (k) => (store.has(k) ? store.get(k) : null)),
    setItemAsync: jest.fn(async (k, v) => void store.set(k, v)),
    deleteItemAsync: jest.fn(async (k) => void store.delete(k)),
    __store: store,
  };
});

jest.mock("@react-native-community/netinfo", () => ({
  __esModule: true,
  default: { fetch: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })) },
}));

require("./support/rn-shims").installRnShims();
// Record the app's own API traffic (after `rn-shims`, whose XHR sends through the patched fetch).
require("./support/http-log").installRecorder();
