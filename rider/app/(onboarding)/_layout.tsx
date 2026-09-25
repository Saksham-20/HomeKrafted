import { Stack } from "expo-router";

import { colors } from "@/theme";

/**
 * The onboarding stack keeps the **native** header, unlike every other
 * screen in this app — a bare chevron and nothing else (`title: ""`),
 * because `StepHeader` already draws the real title big inside the
 * scroll body. This buys the standard iOS swipe-back and the Android
 * hardware/gesture back for free, with VoiceOver/TalkBack support that a
 * hand-rolled `BackBar` would have to reimplement — worth it for a
 * ten-screen linear flow where "how do I go back" is asked once per step.
 */
export default function OnboardingLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: true,
        title: "",
        headerBackTitle: "",
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.pine,
      }}
    />
  );
}
