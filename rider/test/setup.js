// `expo-secure-store`, NetInfo and the camera/location modules are native;
// jest runs on node. Each is stubbed with the smallest behaviour the app
// actually uses, so a spec exercises OUR logic rather than a mock's — the
// same shape as `mobile/test/setup.js`.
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
// one keeps the spec honest about the real API surface (promise-based,
// `getItem` answers `null` — not `undefined` — for a key never written).
jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

jest.mock("expo-location", () => ({
  PermissionStatus: { GRANTED: "granted", DENIED: "denied", UNDETERMINED: "undetermined" },
  Accuracy: { High: 4, Balanced: 3 },
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  requestBackgroundPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  getCurrentPositionAsync: jest.fn(async () => ({
    coords: { latitude: 30.7419, longitude: 76.7906 },
  })),
}));

jest.mock("expo-image-picker", () => ({
  MediaTypeOptions: { Images: "Images" },
  launchCameraAsync: jest.fn(async () => ({
    canceled: false,
    assets: [{ uri: "file:///tmp/fixture.jpg", width: 1200, height: 1600 }],
  })),
  requestCameraPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
}));

jest.mock("expo-image-manipulator", () => ({
  SaveFormat: { JPEG: "jpeg" },
  manipulateAsync: jest.fn(async (uri) => ({ uri, width: 1600, height: 1200 })),
}));

// The safe-area insets are a native measurement, and a screen rendered
// without `SafeAreaProvider` throws rather than defaulting. A phone-shaped
// constant instead, so the padding arithmetic a spec DOES care about still
// runs without every screen needing its own provider.
jest.mock("react-native-safe-area-context", () => {
  const actual = jest.requireActual("react-native-safe-area-context");
  const insets = { top: 59, right: 0, bottom: 34, left: 0 };
  return {
    ...actual,
    useSafeAreaInsets: () => insets,
    useSafeAreaFrame: () => ({ x: 0, y: 0, width: 402, height: 874 }),
  };
});
