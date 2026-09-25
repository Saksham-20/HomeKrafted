/**
 * The gate. Every cold start and every sign-in lands here first, and it
 * decides — never a screen deciding for itself — where a rider belongs:
 * `/login` (no session), an onboarding step (an incomplete application,
 * resumed at the first thing left to do), `/(onboarding)/status` (under
 * review, rejected, or the account is paused), or `/(app)` (approved).
 *
 * A failed `GET /rider/me` is a `Notice` with Try again, never a silent
 * redirect to the wrong place — the CLAUDE.md rule that a failed read is
 * never mistaken for an empty or "not yet" state.
 */
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { Redirect } from "expo-router";

import { isAccountClosed } from "@/account/closed";
import { useAuth } from "@/auth/AuthContext";
import { hasConfirmedLanguage } from "@/i18n";
import { firstIncompleteStep } from "@/onboarding/steps";
import { useRiderMe } from "@/onboarding/useRiderMe";
import { colors, space } from "@/theme";
import { Notice } from "@/components/Notice";

export default function Gate() {
  const { isSignedIn } = useAuth();
  if (!isSignedIn) return <Redirect href="/login" />;
  return <SignedInGate />;
}

function SignedInGate() {
  const { data, loading, error, reload } = useRiderMe();
  const [languageChecked, setLanguageChecked] = useState(false);
  const [languageConfirmed, setLanguageConfirmed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void hasConfirmedLanguage().then((confirmed) => {
      if (cancelled) return;
      setLanguageConfirmed(confirmed);
      setLanguageChecked(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return (
      <View style={styles.center}>
        <Notice tone="danger" onRetry={reload}>
          {error}
        </Notice>
      </View>
    );
  }

  if (loading || !languageChecked || !data) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.pine} size="large" />
      </View>
    );
  }

  if (!languageConfirmed) return <Redirect href="/(onboarding)/language" />;

  // A closed account is checked before "approved": `exitedAt` set on a rider
  // the status still calls approved must not reach the go-online control.
  if (isAccountClosed(data)) return <Redirect href="/(onboarding)/status" />;
  if (data.status === "approved") return <Redirect href="/(app)" />;
  if (data.status === "under_review" || data.status === "suspended") {
    return <Redirect href="/(onboarding)/status" />;
  }
  if (data.status === "rejected") return <Redirect href="/(onboarding)/status" />;

  const step = firstIncompleteStep(data);
  return <Redirect href={`/(onboarding)/${step}` as never} />;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg, padding: space.s5 },
});
