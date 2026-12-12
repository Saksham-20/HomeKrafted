// `expo-secure-store` and NetInfo are native modules; jest runs on node.
// Both are stubbed with the smallest behaviour the shims actually use, so
// a spec exercises OUR logic rather than a mock's.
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

// AsyncStorage ships its own jest mock; using it rather than a hand-rolled
// one keeps the spec honest about the real API surface (it is
// promise-based and `getItem` answers `null`, not `undefined`, for a key
// that was never written — which is what `LocationContext` branches on).
jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

// expo-location is a native module. Stubbed at the two calls the provider
// makes, so a spec drives OUR branches — granted, denied, and thrown —
// rather than a mock's.
jest.mock("expo-location", () => ({
  PermissionStatus: { GRANTED: "granted", DENIED: "denied", UNDETERMINED: "undetermined" },
  Accuracy: { Balanced: 3 },
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  getCurrentPositionAsync: jest.fn(async () => ({
    coords: { latitude: 30.7419, longitude: 76.7906 },
  })),
}));

// `expo-crypto` is a native module; `randomUUID` is the only thing this
// app uses it for (the checkout Idempotency-Key). Counted rather than
// randomised so a spec can assert the key is minted ONCE per attempt and
// not once per press — the M26 rule, and the whole reason the key exists.
let uuidCounter = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: jest.fn(() => `uuid-${(uuidCounter += 1)}`),
}));

// `react-native-razorpay` is a native module with an untranspiled ESM
// entry point. Stubbed at the one call the wrapper makes: a spec drives
// OUR branches — completed, dismissed, declined, and the refusal when the
// server has no usable keys — rather than a mock's.
jest.mock("react-native-razorpay", () => ({
  __esModule: true,
  default: { open: jest.fn(async () => ({ razorpay_payment_id: "pay_test" })) },
}));

// The safe-area insets are a native measurement, and a screen rendered
// without `SafeAreaProvider` throws rather than defaulting — which is
// correct in the app (a silent zero would put the first line back under
// the Dynamic Island) and useless in a spec, where every screen would
// need a provider it is not testing. A phone-shaped constant instead, so
// the padding arithmetic a spec *does* care about still runs.
jest.mock("react-native-safe-area-context", () => {
  const actual = jest.requireActual("react-native-safe-area-context");
  const insets = { top: 59, right: 0, bottom: 34, left: 0 };
  return {
    ...actual,
    useSafeAreaInsets: () => insets,
    useSafeAreaFrame: () => ({ x: 0, y: 0, width: 402, height: 874 }),
  };
});
