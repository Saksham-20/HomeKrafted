import { Stack } from "expo-router";

import { usePushNotifications } from "@/push/usePushNotifications";

/**
 * R5b: replaces the single "you're approved" screen with the real shell.
 * `(tabs)` is its own nested navigator (Home/Earnings/Cash/Account); this
 * outer `Stack` is what lets `job/[id]`, `disclosure`, `permissions` and
 * (R5c) the `account/*` drill-downs push OVER the tab bar rather than
 * living inside it — a rider mid-delivery, reading the location
 * disclosure, or three levels into Account shouldn't see tabs they could
 * tap away to and lose their place.
 */
export default function AppLayout() {
  // R6a: register this phone for pushes, and act on one that arrives or is tapped. Mounted here
  // because this layout is what an approved, signed-in rider is inside for the whole session;
  // the polling in `offers/useOfferPolling.ts` is untouched and remains the source of truth.
  usePushNotifications();

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="job/[id]" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="disclosure" options={{ presentation: "fullScreenModal" }} />
      <Stack.Screen name="permissions" />
      <Stack.Screen name="account/id-card" />
      <Stack.Screen name="account/documents" />
      <Stack.Screen name="account/help" />
      <Stack.Screen name="account/data" />
      <Stack.Screen name="account/tickets/index" />
      <Stack.Screen name="account/tickets/new" />
      <Stack.Screen name="account/tickets/[id]" />
    </Stack>
  );
}
