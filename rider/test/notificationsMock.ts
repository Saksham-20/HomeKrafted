/**
 * A stand-in for `expo-notifications` that keeps the REAL enums and constants
 * (`AndroidImportance.MAX`, `AndroidNotificationVisibility.PRIVATE`,
 * `DEFAULT_ACTION_IDENTIFIER`) and replaces every function that would reach a
 * native module with a `jest.fn()`. A spec asserting `importance: 7` then
 * asserts the number the SDK really uses, not one a hand-written mock made up.
 *
 * Loaded inside a `jest.mock` factory:
 *   jest.mock("expo-notifications", () => require("./notificationsMock").makeNotificationsMock());
 *
 * The real module prints an Expo Go warning the moment it is imported under
 * jest (`isRunningInExpoGo()` is true here); that is silenced for the one
 * `requireActual`, so a passing run is quiet.
 */
export function makeNotificationsMock(): Record<string, unknown> {
  const warn = console.warn;
  console.warn = () => undefined;
  let actual: Record<string, unknown>;
  try {
    actual = jest.requireActual("expo-notifications");
  } finally {
    console.warn = warn;
  }
  return {
    ...actual,
    setNotificationChannelAsync: jest.fn(async () => null),
    setNotificationHandler: jest.fn(),
    getPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
    requestPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
    getDevicePushTokenAsync: jest.fn(async () => ({ type: "android", data: "fcm-token-default-000000000000" })),
    addPushTokenListener: jest.fn(() => ({ remove: jest.fn() })),
    addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
    addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
    getLastNotificationResponse: jest.fn(() => null),
    clearLastNotificationResponse: jest.fn(),
  };
}
